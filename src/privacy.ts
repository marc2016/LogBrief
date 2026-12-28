// Replaces IP addresses and private values by placeholders before anything leaves the machine,
// and puts them back afterwards. The placeholders tell only whether an address is internal.
import { type BlockList, isIP } from 'node:net';
import { type Config, networkList } from './config.ts';

const internal = networkList([
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '224.0.0.0/4',
  '255.255.255.255',
  '::/127',
  'fc00::/7',
  'fe80::/10',
  'ff00::/8',
]);

/** Whether a list of networks has an address. */
export const isListed = (list: BlockList, address: string) =>
  list.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');

/** Whether an address belongs to no one on the internet. */
export const isInternal = (address: string) => isListed(internal, address);

const placeholder = /\b(INT|EXT|NAME)-(\d+)\b/g;

/** A value that Claude must not get, in what is otherwise meant for it. */
export class PrivateValue {
  readonly text: string;

  constructor(text: string) {
    this.text = text;
  }

  /** Nothing gets out if somebody forgets to replace it. */
  toJSON(): string {
    return '(hidden)';
  }
}

export interface Privacy {
  hide(text: string): string;
  /** Replaces a whole value, whatever it is. */
  hideValue(value: string): string;
  restore(text: string): string;
}

/** All IPv6 addresses that parts of a text may be, if it is divided at colons and dots. */
function addressesWithin(run: string): string[] {
  const starts = [0, ...[...run.matchAll(/[:.]/g)].map(({ index }) => index + 1)];
  const ends = [...starts.slice(1).flatMap((at) => [at - 1, at]), run.length];
  return starts.flatMap((start) =>
    ends
      .filter((end) => end > start + 2 && end - start <= 45)
      .map((end) => run.slice(start, end))
      .filter((part) => isIP(part) === 6),
  );
}

const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

/** @param names private values that are also replaced within texts, such as earlier answers */
export function createPrivacy(config: Config['privacy'], names: readonly string[] = []): Privacy {
  // The longest first, because one may be part of another.
  const known = [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length);
  const nameIn =
    known.length > 0
      ? new RegExp(
          `(?<![\\p{L}\\p{N}_])(?:${known.map(escaped).join('|')})(?![\\p{L}\\p{N}_])`,
          'gu',
        )
      : undefined;
  const keep = networkList(config.keep);
  const listed = Array.isArray(config.replace) ? networkList(config.replace) : undefined;
  const placeholders = new Map<string, string>();
  const originals = new Map<string, string>();

  function isHidden(address: string): boolean {
    if (isListed(keep, address)) return false;
    if (listed) return isListed(listed, address);
    if (config.replace === 'public') return !isListed(internal, address);
    if (config.replace === 'private') return isListed(internal, address);
    return config.replace === 'all';
  }

  function replaced(kind: 'INT' | 'EXT' | 'NAME', value: string): string {
    // An address may also have been typed as a name.
    const key = kind === 'NAME' ? `name ${value}` : value;
    let name = placeholders.get(key);
    if (!name) {
      name = `${kind}-${placeholders.size + 1}`;
      placeholders.set(key, name);
      originals.set(name, value);
    }
    return name;
  }

  const hideAddress = (address: string) =>
    isHidden(address) ? replaced(isListed(internal, address) ? 'INT' : 'EXT', address) : address;

  /** Handles a run of characters that addresses are made of. */
  function hideRun(run: string): string {
    if (isIP(run)) return hideAddress(run);
    // "from 192.0.2.1." or "client:2001:db8::1:"
    const [, before = '', inner = '', after = ''] = /^([.:]?)(.*?)([.:]?)$/.exec(run)!;
    for (const [head, address, tail] of [
      [before, inner, after],
      [before, inner + after, ''],
      ['', before + inner, after],
    ] as const) {
      if (isIP(address)) return head + hideAddress(address) + tail;
    }
    // "2001:db8:1:2:3:4:5:6:443" or "src:2001:db8:1:2:3:4:5:6". Where the address begins and ends
    // cannot always be told, so everything around it is replaced as well.
    const within = addressesWithin(run).filter(isHidden);
    if (within.length > 0)
      return replaced(within.every((one) => isListed(internal, one)) ? 'INT' : 'EXT', run);
    // "192.0.2.1:443"
    return run.replace(/\d{1,3}(?:\.\d{1,3}){3}/g, (part) =>
      isIP(part) ? hideAddress(part) : part,
    );
  }

  const hideRest = (text: string) =>
    text
      // A log line that contains something like a placeholder must not be mixed up with one.
      .replace(placeholder, '$1_$2')
      .replace(
        // The end of a word such as "iface:" does not belong to the address behind it.
        /(?<=[\p{L}_])([A-Fa-f]+)(?=:)|[0-9A-Fa-f:.]{2,}/gu,
        (run, word?: string) => word ?? hideRun(run),
      );

  /** The names first, because they may contain anything, also an address. */
  function hide(text: string): string {
    let result = '';
    let end = 0;
    for (const match of nameIn ? text.matchAll(nameIn) : []) {
      result += hideRest(text.slice(end, match.index)) + replaced('NAME', match[0]);
      end = match.index + match[0].length;
    }
    return result + hideRest(text.slice(end));
  }

  return {
    hide,
    hideValue: (value) => replaced('NAME', value),
    restore: (text) => text.replace(placeholder, (name) => originals.get(name) ?? name),
  };
}
