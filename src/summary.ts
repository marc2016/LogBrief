// Has Loki count what the configuration asks for. Loki returns at most 5,000 lines per
// query, so the lines themselves are never fetched for the summary.
import { clean } from './clean.ts';
import { type Count, type Query } from './config.ts';
import type { Loki } from './loki.ts';

/** A period in seconds since 1970, without its start and with its end. */
export interface Window {
  start: number;
  end: number;
}

export interface Entry {
  /** The values of the fields counted by, in their order; empty if a line had none. */
  values: string[];
  count: number;
}

export interface CountResult {
  by: string[];
  /** Highest count first. */
  entries: Entry[];
  /** Lines that have none of the fields. */
  without: number;
  /** There were at least as many values as may be fetched, so some may be missing. */
  truncated: boolean;
}

export interface QueryResult {
  name: string;
  window: Window;
  /** Lines without the known ones. */
  total: number;
  /** Known lines that were left out. */
  known: number;
  counts: CountResult[];
}

/** A LogQL string. Backticks keep regular expressions readable. */
export function quote(text: string): string {
  return text.includes('`') ? JSON.stringify(text) : `\`${text}\``;
}

/** The log query with its fields read, still without counting. */
export function linesQuery(query: Query): string {
  const { parse } = query;
  if (!parse) return query.logql;
  if ('logfmt' in parse) return `${query.logql} | logfmt ${parse.logfmt.join(', ')}`;
  return [query.logql, ...parse.regex.map((regex) => `| regexp ${quote(regex)}`)].join(' ');
}

const range = (window: Window) => `[${window.end - window.start}s]`;

export function totalQuery(lines: string, window: Window): string {
  return `sum(count_over_time(${lines} ${range(window)}))`;
}

export function countQuery(
  lines: string,
  count: Pick<Count, 'by'>,
  window: Window,
  limit: number,
): string {
  const by = count.by.join(', ');
  // Without keep, Loki would hold one series per combination of all fields read.
  return `topk(${limit}, sum by (${by}) (count_over_time(${lines} | keep ${by} ${range(window)})))`;
}

export async function countLines(loki: Loki, lines: string, window: Window): Promise<number> {
  return (await loki.query(totalQuery(lines, window), window.end))[0]?.value ?? 0;
}

/**
 * Runs one configured query with all its counts.
 * @param filter LogQL that leaves out known lines, or an empty text
 */
export async function runQuery(
  loki: Loki,
  query: Query,
  window: Window,
  maxSeries: number,
  filter = '',
): Promise<QueryResult> {
  const lines = [linesQuery(query), filter].filter(Boolean).join(' ');
  const total = await countLines(loki, lines, window);
  const known = filter ? (await countLines(loki, linesQuery(query), window)) - total : 0;
  const counts: CountResult[] = [];
  for (const count of query.count) {
    const samples = await loki.query(countQuery(lines, count, window, maxSeries), window.end);
    const all = samples
      .map(({ labels, value }) => ({
        values: count.by.map((name) => clean(labels[name] ?? '')),
        count: value,
      }))
      .sort((a, b) => b.count - a.count || (a.values.join('\0') < b.values.join('\0') ? -1 : 1));
    const entries = all.filter(({ values }) => values.some((value) => value !== ''));
    counts.push({
      by: count.by,
      entries,
      without: all.reduce((sum, one) => sum + (entries.includes(one) ? 0 : one.count), 0),
      truncated: samples.length >= maxSeries,
    });
  }
  return { name: query.name, window, total, known: Math.max(0, known), counts };
}
