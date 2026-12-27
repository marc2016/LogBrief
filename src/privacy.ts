// Replaces IP addresses by placeholders before anything leaves the machine, and puts them
// back afterwards. The placeholders tell only whether an address is internal.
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

const placeholder = /\b(INT|EXT)-(\d+)\b/g;

export interface Privacy {
  hide(text: string): string;
  restore(text: string): string;
}

export function createPrivacy(config: Config['privacy']): Privacy {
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

  function hideAddress(address: string): string {
    if (!isHidden(address)) return address;
    let name = placeholders.get(address);
    if (!name) {
      name = `${isListed(internal, address) ? 'INT' : 'EXT'}-${placeholders.size + 1}`;
      placeholders.set(address, name);
      originals.set(name, address);
    }
    return name;
  }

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
    // "192.0.2.1:443"
    return run.replace(/\d{1,3}(?:\.\d{1,3}){3}/g, (part) =>
      isIP(part) ? hideAddress(part) : part,
    );
  }

  return {
    hide: (text) =>
      text
        // A log line that contains something like a placeholder must not be mixed up with one.
        .replace(placeholder, '$1_$2')
        .replace(/[0-9A-Fa-f:.]{2,}/g, hideRun),
    restore: (text) => text.replace(placeholder, (name) => originals.get(name) ?? name),
  };
}
