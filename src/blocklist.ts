// Says whether a public address is known for attacks. That comes from a public list that is
// kept in the data directory, so nobody is told which addresses are looked up.
import { isIP } from 'node:net';
import { PublicList } from './lists.ts';
import { isInternal } from './privacy.ts';

const day = 86_400_000;
/** Addresses change hands. An older list would accuse the wrong people. */
const longestUse = 14 * day;

const list = new PublicList({
  folder: 'blocklist',
  file: 'ipsum.txt',
  // Joined every day from more than 30 public lists by https://github.com/stamparm/ipsum, and
  // in the public domain (Unlicense). Level 3 has the addresses that are on at least three of
  // them, which keeps false alarms rare.
  url: 'https://raw.githubusercontent.com/stamparm/ipsum/master/levels/3.txt',
  about: 'known attackers',
  refreshAfter: day,
  read: (content) => {
    const lines = content.toString('utf8').split(/\r?\n/).filter(Boolean);
    if (lines.length === 0 || !lines.every((line) => isIP(line)))
      throw new Error('it is no list of addresses');
    return new Set(lines);
  },
});

/** Gets the list if it is missing or older than a day. */
export const updateBlocklist = list.update.bind(list);
/** The same between the reports: after a failure, it waits a little before it tries again. */
export const watchBlocklist = list.watch.bind(list);

function current(directory: string): Set<string> | undefined {
  const newest = list.newest(directory);
  return newest && Date.now() - newest.time < longestUse ? newest.content : undefined;
}

/** Why no address can be marked; undefined if they can, or the list is still on its way. */
export const blocklistFailure = (directory: string): string | undefined =>
  current(directory) ? undefined : list.failure(directory);

/** Looks up addresses in the list of a data directory, if there is one that is new enough. */
export function blocklistIn(directory: string): (address: string) => boolean {
  const addresses = current(directory);
  return (address) => addresses?.has(address) === true && !isInternal(address);
}
