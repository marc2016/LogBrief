// Gets Claude Code. It may not be passed on, so the published image does not contain it:
// it comes from Anthropic's own package, once, into the data directory.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { ClaudeError } from './claude.ts';

export interface Download {
  version: string;
  url: string;
  /** SHA-512 in Base64, as npm gives it. */
  sha512: string;
}

const version = '2.1.352';
// From `npm view @anthropic-ai/claude-code-linux-x64@<version> dist.integrity`, and -arm64.
const hashes: Record<string, string> = {
  'linux-x64':
    'vQxyky4iTGbBPk9U8I4LGM7TR7M2pqfxhuMtGp5naZCjBB6nPeCOs61EgMmPrcGwq89/Q9EjNnOV9U1rCVWzBQ==',
  'linux-arm64':
    'O81z5EDWzCrJ6dHF53qDSODrD3Y2wnX2LkNanvryS9e3kkXXYQHiX4kdUQEgDz5ajDT/+sL1XZSpiw7nBIt7EQ==',
};

function downloadFor(platform: string): Download | undefined {
  const sha512 = hashes[platform];
  if (!sha512) return undefined;
  const name = `claude-code-${platform}`;
  const url = `https://registry.npmjs.org/@anthropic-ai/${name}/-/${name}-${version}.tgz`;
  return { version, url, sha512 };
}

function onPath(command: string): boolean {
  return (process.env.PATH ?? '').split(delimiter).some((directory) => {
    try {
      accessSync(join(directory, command), constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

/** Downloads Claude Code unless this version is there already, and returns its path. */
export async function install(
  directory: string,
  { version, url, sha512 }: Download,
  log: (message: string) => void,
): Promise<string> {
  const parent = join(directory, 'claude-code');
  const target = join(parent, version);
  const program = join(target, 'claude');
  if (existsSync(program)) return program;

  log(`Downloading Claude Code ${version}`);
  await mkdir(parent, { recursive: true });
  // Only a complete and checked download gets its final name.
  const work = await mkdtemp(join(parent, 'download-'));
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15 * 60_000) });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const hash = createHash('sha512');
    const hashing = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        done(null, chunk);
      },
    });
    const archive = join(work, 'archive.tgz');
    await pipeline(Readable.fromWeb(response.body), hashing, createWriteStream(archive));
    if (hash.digest('base64') !== sha512) throw new Error('the file is not the expected one');
    const unpack = ['-xzf', archive, '-C', work, '--strip-components=1', 'package/claude'];
    await promisify(execFile)('tar', unpack);
    await rm(archive);
    await rename(work, target).catch((error: unknown) => {
      if (!existsSync(program)) throw error; // Otherwise another process was faster.
    });
    for (const other of await readdir(parent))
      if (other !== version && !other.startsWith('download-'))
        await rm(join(parent, other), { recursive: true, force: true });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  log(`Claude Code ${version} is ready`);
  return program;
}

let running: Promise<string> | undefined;

/** The command that starts Claude Code: an installed one, or else the downloaded one. */
export async function claudeCode(
  directory: string,
  log: (message: string) => void,
): Promise<string> {
  if (onPath('claude')) return 'claude';
  const download = downloadFor(`${process.platform}-${process.arch}`);
  if (!download) throw new ClaudeError('Claude Code is not installed', true);
  running ??= install(directory, download, log).finally(() => (running = undefined));
  try {
    return await running;
  } catch (error) {
    const { message, cause } = error as Error;
    const reason = cause instanceof Error ? `${message}: ${cause.message}` : message;
    throw new ClaudeError(`Claude Code could not be downloaded: ${reason}`, true);
  }
}
