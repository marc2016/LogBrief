// Logos that somebody gave the address of. Each one is downloaded once and kept in the data
// directory, so that opening a page asks nobody but LogBrief.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Config } from './config.ts';

const timeout = 10_000;
const largest = 1_000_000;
const prefix = 'own-';

/** Why a picture was refused, for the texts of the web interface. */
export class LogoError extends Error {
  readonly reason: 'noPicture' | 'tooBig' | undefined;

  constructor(message: string, reason?: 'noPicture' | 'tooBig') {
    super(message);
    this.reason = reason;
  }
}

/** The type of a picture by its content, because servers and names of files may be wrong. */
export function pictureType(content: Buffer): string | undefined {
  const starts = (bytes: string, at = 0) =>
    content.subarray(at, at + bytes.length).equals(Buffer.from(bytes, 'latin1'));
  if (starts('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (starts('\xff\xd8\xff')) return 'image/jpeg';
  if (starts('GIF87a') || starts('GIF89a')) return 'image/gif';
  if (starts('RIFF') && starts('WEBP', 8)) return 'image/webp';
  if (starts('ftypavif', 4)) return 'image/avif';
  if (starts('\0\0\x01\0')) return 'image/x-icon';
  // Before the element there may be a declaration, comments and a document type.
  const text = content.toString('utf8').replace(/^\uFEFF/, '');
  if (/^\s*<(\?xml|!--|!DOCTYPE svg|svg[\s>])/i.test(text) && /<svg[\s>]/i.test(text))
    return /<html[\s>]/i.test(text) ? undefined : 'image/svg+xml';
  return undefined;
}

/** The name that the logo of an address has here. */
export const logoName = (url: string) =>
  prefix + createHash('sha256').update(url).digest('hex').slice(0, 32);

const folder = (directory: string) => join(directory, 'logos');

export const hasLogo = (directory: string, url: string) =>
  existsSync(join(folder(directory), logoName(url)));

/** A kept logo by its name; undefined if there is none. */
export function readLogo(
  directory: string,
  name: string,
): { type: string; content: Buffer } | undefined {
  if (!/^own-[0-9a-f]{32}$/.test(name)) return undefined;
  try {
    const content = readFileSync(join(folder(directory), name));
    const type = pictureType(content);
    return type ? { type, content } : undefined;
  } catch {
    return undefined;
  }
}

/** On GitHub, the address in the browser is that of a page around the file. */
export function fileAddress(url: string): string {
  const { hostname, pathname } = new URL(url);
  const file = /^\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/.exec(pathname);
  if (!file || !/^(www\.)?github\.com$/.test(hostname)) return url;
  return `https://raw.githubusercontent.com/${file[1]}/${file[2]}`;
}

async function download(url: string): Promise<Buffer> {
  const response = await fetch(fileAddress(url), { signal: AbortSignal.timeout(timeout) });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new LogoError(`HTTP ${response.status}`);
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > largest) throw new LogoError('it is bigger than 1 MB', 'tooBig');
    parts.push(part);
  }
  const content = Buffer.concat(parts);
  if (!pictureType(content)) throw new LogoError('it is no picture', 'noPicture');
  return content;
}

/** Downloads the logo at an address and keeps it. Throws a LogoError if that is not possible. */
export async function fetchLogo(directory: string, url: string): Promise<void> {
  let content: Buffer;
  try {
    content = await download(url);
  } catch (error) {
    if (error instanceof LogoError) throw error;
    const { message, cause } = error as Error;
    throw new LogoError(cause instanceof Error ? cause.message || message : message);
  }
  mkdirSync(folder(directory), { recursive: true });
  const path = join(folder(directory), logoName(url));
  const work = `${path}.${process.pid}`;
  writeFileSync(work, content);
  renameSync(work, path);
}

/** The addresses of all logos that are set. */
export const logoAddresses = (services: Config['services']): string[] => [
  ...new Set(Object.values(services).flatMap((one) => (typeof one === 'string' ? [] : [one.logo]))),
];

/** Gets the logos that are missing, for example after they were set in config.yaml. */
export async function updateLogos(
  { services, storage }: Pick<Config, 'services' | 'storage'>,
  log: (message: string) => void,
): Promise<void> {
  const { directory } = storage;
  const wanted = logoAddresses(services);
  try {
    const names = new Set(wanted.map(logoName));
    if (existsSync(folder(directory)))
      for (const file of readdirSync(folder(directory)))
        if (!names.has(file)) rmSync(join(folder(directory), file), { force: true });
  } catch (error) {
    log(`Old logos could not be removed: ${(error as Error).message}`);
  }
  await Promise.all(
    wanted
      .filter((url) => !hasLogo(directory, url))
      .map((url) =>
        fetchLogo(directory, url).catch((error: Error) =>
          log(`The logo at ${url} could not be loaded: ${error.message}`),
        ),
      ),
  );
}
