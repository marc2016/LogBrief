// The weekly report: the lines per day of the last week next to those of the week before, and
// what has clearly become more. Loki counts one day after the other, as for the daily report.
import { keyOf } from './compare.ts';
import type { Config, Query } from './config.ts';
import { knownFilter } from './known.ts';
import type { Loki } from './loki.ts';
import {
  countTitle,
  type Day,
  type Development,
  type Draft,
  failureReport,
  fieldsOf,
  type ReportCount,
  type ReportEntry,
  type ReportSection,
} from './report.ts';
import {
  finish,
  messageOf,
  rateAndFinish,
  readyOrigins,
  type RunOptions,
  type RunResult,
} from './run.ts';
import {
  countLines,
  filteredLines,
  linesQuery,
  type QueryResult,
  runQuery,
  type Window,
} from './summary.ts';
import { texts } from './texts.ts';

const day = 86_400;
const week = 7;
/** With fewer days, an average says little. */
const fewestDays = 3;
/** Fewer days are no week to speak of going up or down. */
const fewestSteady = 5;
/** So many values that rose are listed for each count. */
const shownRises = 5;

const sum = (counts: readonly number[]) => counts.reduce((a, b) => a + b, 0);
const mean = (counts: readonly number[]) => (counts.length > 0 ? sum(counts) / counts.length : 0);

/** Whether two sums of lines differ by more than what chance does to them. */
const beyondChance = (a: number, b: number) => Math.abs(a - b) > 3 * Math.sqrt(a + b);

/** Whether the counts go up from day to day. Single days may be out of line. */
function rises(counts: readonly number[]): boolean {
  if (counts.length < fewestSteady) return false;
  let up = 0;
  let pairs = 0;
  counts.forEach((later, i) => {
    for (const earlier of counts.slice(0, i)) {
      pairs++;
      if (later > earlier) up++;
    }
  });
  const [first, last] = [sum(counts.slice(0, 3)), sum(counts.slice(-3))];
  return up >= 0.85 * pairs && last >= 1.25 * first && beyondChance(first, last);
}

/** Compares the lines per day of a week with those of the week before. */
export function develop(now: readonly number[], before: readonly number[]): Development {
  const development: Development = { perDay: mean(now) };
  if (rises(now)) development.steady = 'up';
  else if (rises([...now].reverse())) development.steady = 'down';
  if (now.length < fewestDays || before.length < fewestDays) return development;
  development.before = mean(before);
  // As if both weeks had equally many days.
  const [a, b] = [sum(now), development.before * now.length];
  if (beyondChance(a, b)) {
    if (a >= 1.5 * b) development.trend = 'more';
    else if (b >= 1.5 * a) development.trend = 'less';
  }
  return development;
}

interface LoggedDay extends Window {
  logs: boolean;
  /** Counts for the averages. Days next to one without logs do not, they may be cut off. */
  whole: boolean;
}

/** Whether there are lines at all. Throws if that cannot be told. */
async function hasLogs(loki: Loki, config: Config, window: Window): Promise<boolean> {
  const { heartbeat } = config.source;
  let failure: { error: unknown } | undefined;
  for (const lines of heartbeat ? [heartbeat] : config.queries.map(linesQuery)) {
    try {
      if ((await countLines(loki, lines, window)) > 0) return true;
    } catch (error) {
      failure = { error };
    }
  }
  if (failure) throw failure.error;
  return false;
}

async function findDays(loki: Loki, config: Config, now: number): Promise<LoggedDay[]> {
  const found: (Window & { logs: boolean })[] = [];
  // One more day tells whether the oldest one is whole.
  for (let i = 2 * week + 1; i > 0; i--) {
    const window = { start: now - i * day, end: now - (i - 1) * day };
    found.push({ ...window, logs: await hasLogs(loki, config, window) });
  }
  const days = found.slice(1).map((one, i) => {
    const [before, after] = [found[i]!, found[i + 2]];
    return { ...one, whole: one.logs && before.logs && (after?.logs ?? true) };
  });
  // Right after the start there may be only one that is cut off, which is better than nothing.
  if (!days.slice(week).some(({ whole }) => whole))
    for (const one of days.slice(week)) one.whole = one.logs;
  return days;
}

/** What Loki counted for one day. */
interface Counted {
  result: QueryResult;
  /** In this week and not in the one before. */
  now: boolean;
  whole: boolean;
}

/** The values of a count that became more, the strongest first. */
function risingValues(
  config: Config,
  query: Query,
  index: number,
  results: Counted[],
): ReportCount {
  const settings = query.count[index]!;
  const counts = results.map(({ result, ...one }) => {
    const { entries, truncated } = result.counts[index]!;
    return {
      ...one,
      values: new Map(entries.map((entry) => [keyOf(settings, entry.values), entry.count])),
      // What is missing in a list that was cut off had at most as many lines as its last one.
      // For this week it counts as nothing, so that no rise is made up.
      missing: truncated && !one.now ? (entries.at(-1)?.count ?? 0) : 0,
    };
  });
  const keys = new Set(counts.flatMap(({ now, values }) => (now ? [...values.keys()] : [])));
  const rising: ReportEntry[] = [];
  for (const key of keys) {
    const of = (wanted: typeof counts) =>
      wanted.map(({ values, missing }) => values.get(key) ?? missing);
    const whole = counts.filter((one) => one.whole);
    const development = develop(
      of(whole.filter(({ now }) => now)),
      of(whole.filter(({ now }) => !now)),
    );
    if (development.trend !== 'more' && development.steady !== 'up') continue;
    const isNew = development.before === 0;
    // Where new values are not reported, because there are new ones all the time.
    if (isNew && settings.new === 'ignore') continue;
    const values = JSON.parse(key) as string[];
    rising.push({
      fields: fieldsOf(config, query, settings.by, values),
      count: sum(of(counts.filter(({ now }) => now))),
      isNew,
      week: development,
    });
  }
  const growth = ({ week }: ReportEntry) => week!.perDay - (week!.before ?? 0);
  rising.sort((a, b) => growth(b) - growth(a));
  return {
    title: countTitle(config, query, settings),
    entries: rising.slice(0, shownRises),
    different: rising.length,
    otherNew: rising.slice(shownRises).filter(({ isNew }) => isNew).length,
  };
}

async function readSection(
  loki: Loki,
  config: Config,
  query: Query,
  days: LoggedDay[],
): Promise<ReportSection> {
  // With the known lines left out from the start, Loki does not have to count them as well.
  const logql = filteredLines(query, knownFilter(query, config.known));
  const plain: Query = { ...query, logql, parse: undefined };
  const results: Counted[] = [];
  const shown: Day[] = [];
  for (const [i, { start, end, logs, whole }] of days.entries()) {
    const window = { start, end };
    if (!logs) {
      shown.push(window);
      continue;
    }
    const result = await runQuery(loki, plain, window, config.source.max_series);
    results.push({ result, now: i >= week, whole });
    shown.push({ ...window, count: result.total });
  }
  const totals = (now: boolean) =>
    results.filter((one) => one.whole && one.now === now).map(({ result }) => result.total);
  return {
    name: query.name,
    title: query.title ?? query.name,
    window: { start: days[week]!.start, end: days.at(-1)!.end },
    total: sum(shown.slice(week).map(({ count }) => count ?? 0)),
    known: 0,
    ...(query.steps && { steps: query.steps }),
    counts: query.count.map((_, index) => risingValues(config, query, index, results)),
    week: { ...develop(totals(true), totals(false)), days: shown },
  };
}

/** Makes and sends the weekly report. What the daily one remembers stays as it is. */
export async function runWeek(options: RunOptions): Promise<RunResult> {
  const { config, loki, now, log } = options;
  const { language } = config.claude;
  const { timezone } = config.schedule;
  const t = texts[language];
  const window = { start: now - week * day, end: now };
  const fail = (kind: 'empty' | 'failed', problems: string[]) =>
    finish(options, { ...failureReport(config, now, window, kind, problems), kind: 'week' });

  if (config.queries.length === 0) return fail('failed', [t.noQueries]);
  let days: LoggedDay[];
  try {
    days = await findDays(loki, config, now);
  } catch (error) {
    log(messageOf(error));
    return fail('failed', [messageOf(error)]);
  }
  if (!days.slice(week).some(({ logs }) => logs)) return fail('empty', []);

  const draft: Draft = {
    version: 1,
    kind: 'week',
    created: now,
    language,
    timezone,
    window,
    alerts: [],
    baseline: [],
    problems: [],
    sections: [],
  };
  const reasons = new Set<string>();
  for (const query of config.queries) {
    try {
      draft.sections.push(await readSection(loki, config, query, days));
    } catch (error) {
      log(`Query ${query.name}, for the week: ${messageOf(error)}`);
      reasons.add(messageOf(error));
      draft.problems.push(t.queryFailed(query.title ?? query.name, messageOf(error)));
    }
  }
  if (draft.sections.length === 0) return fail('failed', [...reasons]);
  const whole = (part: LoggedDay[]) => part.filter((one) => one.whole).length;
  if (whole(days.slice(week)) < fewestDays) draft.note = t.week.fewDays;
  else if (whole(days.slice(0, week)) < fewestDays) draft.note = t.week.noComparison;
  return rateAndFinish(options, draft, await readyOrigins(options, window.start));
}
