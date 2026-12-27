// Has Loki count what the configuration asks for. Loki returns at most 5,000 lines per
// query, so the lines themselves are never fetched for the summary.
import { clean } from './clean.ts';
import { type Count, type Query } from './config.ts';
import type { Loki, LokiSeries } from './loki.ts';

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
  /** The fields that tell whether an entry is new, if not all. */
  newBy?: string[] | undefined;
  /** For how many days its values are remembered, if not as long as those of the others. */
  rememberDays?: number | undefined;
  /** Highest count first. */
  entries: Entry[];
  /** Lines that have none of the fields. */
  without: number;
  /** There were at least as many values as may be fetched, so some may be missing. */
  truncated: boolean;
}

/** The lines in equal sections of a period. */
export interface Timeline {
  /** The length of a section in seconds. Only the first one, the oldest, may be shorter. */
  step: number;
  counts: number[];
}

export interface QueryResult {
  name: string;
  window: Window;
  /** Lines without the known ones. */
  total: number;
  /** Known lines that were left out. */
  known: number;
  counts: CountResult[];
  /** Missing if Loki could not count it. */
  timeline?: Timeline | undefined;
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

/** The same without the lines that a filter leaves out. */
export const filteredLines = (query: Query, filter: string) =>
  [linesQuery(query), filter].filter(Boolean).join(' ');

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

/** Counts lines by the values of their fields, once for each grouping. */
export async function readCounts(
  loki: Loki,
  lines: string,
  groupings: readonly Pick<Count, 'by' | 'new_by' | 'remember_days'>[],
  window: Window,
  maxSeries: number,
): Promise<CountResult[]> {
  const counts: CountResult[] = [];
  for (const count of groupings) {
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
      ...(count.new_by && { newBy: count.new_by }),
      ...(count.remember_days !== undefined && { rememberDays: count.remember_days }),
      entries,
      without: all.reduce((sum, one) => sum + (entries.includes(one) ? 0 : one.count), 0),
      truncated: samples.length >= maxSeries,
    });
  }
  return counts;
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
  const lines = filteredLines(query, filter);
  const total = await countLines(loki, lines, window);
  const known = filter ? (await countLines(loki, linesQuery(query), window)) - total : 0;
  const counts = await readCounts(loki, lines, query.count, window, maxSeries);
  return { name: query.name, window, total, known: Math.max(0, known), counts };
}

const hour = 3_600;
const steps = [120, 900, hour, 3 * hour, 6 * hour];
const mostSections = 36;

/** When each section starts and ends. */
export function sectionsOf({ step, counts }: Timeline, window: Window): Window[] {
  return counts.map((_, i) => {
    const end = window.end - (counts.length - 1 - i) * step;
    return { start: Math.max(window.start, end - step), end };
  });
}

/** Counts the lines in sections of the period, for a graph. */
export async function countOverTime(
  loki: Loki & LokiSeries,
  lines: string,
  window: Window,
): Promise<Timeline> {
  const length = window.end - window.start;
  const step = steps.find((one) => length / one <= mostSections) ?? 24 * hour;
  const counts = new Array<number>(Math.ceil(length / step)).fill(0);
  // Loki may move the points to multiples of the step. So it is asked for such points, and the
  // offset leads back to the end of each section.
  const last = Math.ceil(window.end / step) * step;
  const offset = last - window.end;
  const first = last - (counts.length - 1) * step;
  const sections = `[${step}s]${offset > 0 ? ` offset ${offset}s` : ''}`;
  const points = await loki.series(`sum(count_over_time(${lines} ${sections}))`, first, last, step);
  for (const [time, count] of points) {
    const i = Math.round((time - first) / step);
    if (i in counts) counts[i] = count;
  }
  // The first section would reach back beyond the start of the period.
  const rest = length % step;
  if (rest > 0)
    counts[0] = await countLines(loki, lines, { start: window.start, end: window.start + rest });
  return { step, counts };
}
