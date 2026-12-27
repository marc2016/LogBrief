// Remembers what was seen and tells what is new.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { CountResult, Entry, QueryResult, Window } from './summary.ts';

interface SeenCount {
  /** Not all values could be fetched, so a missing one says little. */
  truncated: boolean;
  /** Value to the end of the last run that had it. */
  values: Record<string, number>;
}

interface SeenQuery {
  end: number;
  total: number;
  seconds: number;
  counts: Record<string, SeenCount>;
}

export interface State {
  version: 1;
  queries: Record<string, SeenQuery>;
}

export interface ComparedCount extends Omit<CountResult, 'entries'> {
  entries: (Entry & { isNew: boolean })[];
  /** There was nothing to compare with yet. */
  first: boolean;
  /** The last run did not fetch all values, so what looks new may not be. */
  uncertain: boolean;
}

export interface ComparedQuery extends Omit<QueryResult, 'counts'> {
  counts: ComparedCount[];
  /** The total of the last run, if it covered about the same time. */
  previousTotal: number | undefined;
}

const day = 86_400;
const longest = 7 * day;

export const emptyState = (): State => ({ version: 1, queries: {} });

/**
 * The period of the next run. It reaches back to the end of the last run if that is longer
 * ago, up to a week, so that a missed morning leaves no gap.
 */
export function nextWindow(now: number, period: number, lastEnd: number | undefined): Window {
  const start = now - period;
  if (lastEnd === undefined || lastEnd >= start) return { start, end: now };
  return { start: Math.max(lastEnd, now - Math.max(longest, period)), end: now };
}

type Compared = Pick<CountResult, 'by' | 'newBy' | 'rememberDays'>;

/** Under which name the values of a count are remembered. */
export const seenName = ({ by, newBy }: Compared) =>
  by.join(',') + (newBy ? ` new by ${newBy.join(',')}` : '');

/** What is remembered of an entry: the values that tell whether it is new. */
export const keyOf = ({ by, newBy }: Compared, values: string[]) =>
  JSON.stringify(newBy ? newBy.map((field) => values[by.indexOf(field)] ?? '') : values);

export function compare(
  result: QueryResult,
  previous: SeenQuery | undefined,
  rememberDays: number,
): ComparedQuery {
  const seconds = result.window.end - result.window.start;
  const similar = previous && Math.abs(previous.seconds - seconds) <= seconds * 0.1;
  return {
    ...result,
    previousTotal: similar ? previous.total : undefined,
    counts: result.counts.map((count) => {
      const seen = previous?.counts[seenName(count)];
      const oldest = (previous?.end ?? 0) - (count.rememberDays ?? rememberDays) * day;
      // With newBy, several entries can stand for the same new value. The first one is enough.
      const found = new Set<string>();
      const isNew = (values: string[]) => {
        const key = keyOf(count, values);
        if (!seen || found.has(key) || (seen.values[key] ?? -Infinity) >= oldest) return false;
        found.add(key);
        return true;
      };
      return {
        ...count,
        first: !seen,
        uncertain: seen?.truncated ?? false,
        entries: count.entries.map((entry) => ({ ...entry, isNew: isNew(entry.values) })),
      };
    }),
  };
}

/** The state after a run. Queries that failed are not in the results and stay as they were. */
export function remember(
  state: State,
  results: readonly QueryResult[],
  rememberDays: number,
): State {
  const queries = { ...state.queries };
  for (const result of results) {
    const { end, start } = result.window;
    const counts: Record<string, SeenCount> = {};
    for (const count of result.counts) {
      const name = seenName(count);
      const old = Object.entries(queries[result.name]?.counts[name]?.values ?? {});
      const oldest = end - (count.rememberDays ?? rememberDays) * day;
      counts[name] = {
        truncated: count.truncated,
        values: Object.fromEntries([
          ...old.filter(([, last]) => last >= oldest),
          ...count.entries.map((entry) => [keyOf(count, entry.values), end] as const),
        ]),
      };
    }
    queries[result.name] = { end, total: result.total, seconds: end - start, counts };
  }
  return { version: 1, queries };
}

/** Reads the state; undefined if there is none yet. Throws if it cannot be read. */
export function loadState(path: string): State | undefined {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
  const state = JSON.parse(text) as State;
  if (state?.version !== 1 || typeof state.queries !== 'object')
    throw new Error('it has an unknown format');
  return state;
}

/** Writes a file so that it is either the old or the new one, never half of it. */
export function writeWhole(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.new`, content, { mode: 0o600 });
  renameSync(`${path}.new`, path);
}

export const saveState = (path: string, state: State) => writeWhole(path, JSON.stringify(state));
