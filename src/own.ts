// Knows the public address of the own connection, so that it does not look like a stranger in
// the logs. A provider may change it at any time, so earlier ones are remembered as well.
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { blocklistIn } from './blocklist.ts';
import { writeWhole } from './compare.ts';
import { type Config, networkList } from './config.ts';
import { type FindOrigin, originsIn } from './origins.ts';
import { isInternal, isListed } from './privacy.ts';

/** Answers with nothing but the IPv4 address that the request came from. */
const service = 'https://api.ipify.org';
const timeout = 10_000;
const hour = 3_600;

interface Remembered {
  version: 1;
  /** When each address was last seen to be the own one, in seconds since 1970. */
  addresses: Record<string, number>;
}

const pathOf = (config: Config) => join(config.storage.directory, 'own-addresses.json');

function remembered(config: Config): Remembered['addresses'] {
  try {
    const kept = JSON.parse(readFileSync(pathOf(config), 'utf8')) as Partial<Remembered> | null;
    if (kept?.version === 1 && kept.addresses) return kept.addresses;
  } catch {
    // There is none yet, or it is damaged; the next answer replaces it.
  }
  return {};
}

const lastAsked = new Map<string, number>();

/**
 * Asks for the own address and remembers it. Without an answer, what is known stays.
 * @param pause for how many seconds after the last time nobody is asked again
 */
export async function updateOwnAddress(
  config: Config,
  now: number,
  log: (message: string) => void,
  pause = 0,
): Promise<void> {
  const path = pathOf(config);
  if (!config.own.detect || now - (lastAsked.get(path) ?? -Infinity) < pause) return;
  lastAsked.set(path, now);
  try {
    const response = await fetch(service, { signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const address = (await response.text()).trim();
    if (isIP(address) !== 4 || isInternal(address)) throw new Error('no public address');
    const before = remembered(config);
    const oldest = now - config.storage.keep_days * 24 * hour;
    const addresses = Object.fromEntries(
      Object.entries(before).filter(([, last]) => last >= oldest),
    );
    writeWhole(path, JSON.stringify({ version: 1, addresses: { ...addresses, [address]: now } }));
    if (!Object.hasOwn(before, address)) log(`The own public address is now ${address}`);
  } catch (error) {
    const { message, cause } = error as Error;
    const reason = cause instanceof Error ? `${message}: ${cause.message}` : message;
    log(`The own public address could not be found out: ${reason}`);
  }
}

/** Asks at most once an hour, for the time between the reports. */
export const watchOwnAddress = (config: Config, now: number, log: (message: string) => void) =>
  updateOwnAddress(config, now, log, hour);

/**
 * Says whose addresses are in logs since a time: the own ones, or their country and provider
 * and whether they are known for attacks, each as far as it is switched on.
 */
export function originsSince(config: Config, since: number): FindOrigin {
  const listed = networkList(config.own.addresses);
  const earlier = config.own.detect ? remembered(config) : {};
  // It was still in use for up to an hour after it was last seen. What was given back before
  // the logs begin may already belong to somebody else.
  const isOwn = (address: string) =>
    isIP(address) !== 0 &&
    !address.includes('%') &&
    (isListed(listed, address) ||
      (Object.hasOwn(earlier, address) && earlier[address]! + hour >= since));
  const find = config.origin.enabled ? originsIn(config.storage.directory) : () => undefined;
  const isBad = config.blocklist.enabled ? blocklistIn(config.storage.directory) : () => false;
  return (address) => {
    if (isOwn(address)) return { own: true };
    return isBad(address) ? { ...find(address), listed: true } : find(address);
  };
}
