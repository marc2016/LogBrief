// Says in which country a public address is and who its provider is. Both come from public
// lists that are kept in the data directory, so nobody is told which addresses are looked up.
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { Reader, type Response } from 'mmdb-lib';
import { clean } from './clean.ts';
import { isInternal } from './privacy.ts';
import { type Language, texts } from './texts.ts';

export interface Origin {
  /** ISO 3166, such as DE. */
  country?: string | undefined;
  provider?: string | undefined;
  /** It is the address of the own connection; the rest is not needed then. */
  own?: boolean | undefined;
}

export type FindOrigin = (address: string) => Origin | undefined;

// Built every day by https://github.com/sapics/ip-location-db from public routing data, and in
// the public domain (PDDL).
const source = 'https://github.com/sapics/ip-location-db/releases/download/latest';
const files = { country: 'user-country.mmdb', provider: 'iptoasn-asn.mmdb' };

const refreshAfter = 7 * 86_400_000;
/** A report should not wait for longer. */
const timeout = 120_000;
const largest = 100_000_000;

const pathOf = (directory: string, file: string) => join(directory, 'origins', file);

function modified(path: string): number | undefined {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return undefined;
  }
}

async function update(directory: string, from: string, log: (message: string) => void) {
  for (const file of Object.values(files)) {
    const path = pathOf(directory, file);
    if (Date.now() - (modified(path) ?? 0) < refreshAfter) continue;
    const work = `${path}.${process.pid}`;
    try {
      const response = await fetch(`${from}/${file}`, { signal: AbortSignal.timeout(timeout) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (Number(response.headers.get('content-length')) > largest) throw new Error('too big');
      const content = Buffer.from(await response.arrayBuffer());
      new Reader(content); // Throws if it is something else.
      mkdirSync(join(directory, 'origins'), { recursive: true });
      writeFileSync(work, content);
      renameSync(work, path);
      log(`Updated the list for the ${file === files.country ? 'countries' : 'providers'}`);
    } catch (error) {
      rmSync(work, { force: true });
      const { message, cause } = error as Error;
      const reason = cause instanceof Error ? `${message}: ${cause.message}` : message;
      log(`${file} for the origin of addresses could not be downloaded: ${reason}`);
    }
  }
}

const running = new Map<string, Promise<void>>();

/** Gets the lists if they are missing or older than a week. An old one is better than none. */
export function updateOrigins(
  directory: string,
  log: (message: string) => void,
  from = source,
): Promise<void> {
  let current = running.get(directory);
  if (!current) {
    current = update(directory, from, log).finally(() => running.delete(directory));
    running.set(directory, current);
  }
  return current;
}

const opened = new Map<string, { time: number; reader: Reader<Response> | undefined }>();

/** The list at a path; undefined if there is none or it cannot be read. */
function open(path: string): Reader<Response> | undefined {
  const time = modified(path);
  if (time === undefined) return undefined;
  let one = opened.get(path);
  if (one?.time !== time) {
    let reader: Reader<Response> | undefined;
    try {
      reader = new Reader(readFileSync(path));
    } catch {
      // The next update replaces it.
    }
    one = { time, reader };
    opened.set(path, one);
  }
  return one.reader;
}

/** Looks up addresses in the lists of a data directory, as far as they are there. */
export function originsIn(directory: string): FindOrigin {
  const countries = open(pathOf(directory, files.country));
  const providers = open(pathOf(directory, files.provider));
  const get = (reader: Reader<Response> | undefined, address: string, name: string): string => {
    try {
      const value = (reader?.get(address) as Record<string, unknown> | null | undefined)?.[name];
      return typeof value === 'string' ? value : '';
    } catch {
      return ''; // The list is damaged at this place.
    }
  };
  return (address) => {
    if (!isIP(address) || address.includes('%') || isInternal(address)) return undefined;
    const country = get(countries, address, 'country_code');
    // "DTAG Deutsche Telekom AG" and "GOOGLE - Google LLC" begin with the name of the network.
    const provider = clean(
      get(providers, address, 'autonomous_system_organization').replace(/^\S+ (- )?(?=\S)/, ''),
      40,
    );
    if (!/^[A-Z]{2}$/.test(country) && !provider) return undefined;
    return {
      country: /^[A-Z]{2}$/.test(country) ? country : undefined,
      provider: provider || undefined,
    };
  };
}

/** For example "Deutschland, Deutsche Telekom AG", or "eigene Adresse". */
export function originText({ country, provider, own }: Origin, language: Language): string {
  if (own) return texts[language].ownAddress;
  const name = country && new Intl.DisplayNames(language, { type: 'region' }).of(country);
  return [name, provider].filter(Boolean).join(', ');
}
