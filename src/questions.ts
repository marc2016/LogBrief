// Questions about a report that somebody asks in the web interface. Claude answers them from
// counts: those of the report and the same ones over time, which are read when somebody asks.
import { claudeCode } from './claude-code.ts';
import { answer } from './claude.ts';
import { clean } from './clean.ts';
import { type Config, fieldName, type Query, type Secrets } from './config.ts';
import { knownFilter } from './known.ts';
import type { LokiGroups } from './loki.ts';
import { createPrivacy, PrivateValue } from './privacy.ts';
import {
  countTitle,
  privateValues,
  type Report,
  summaryForClaude,
  visibleForClaude,
} from './report.ts';
import { listReports, loadQuestions, saveQuestions } from './storage.ts';
import { filteredLines, type Window } from './summary.ts';

export interface Question {
  /** Seconds since 1970. */
  asked: number;
  question: string;
  /** Its paragraphs. */
  answer?: string[] | undefined;
  /** The private values in the answer, so that they stay so with the next question. */
  names?: string[] | undefined;
  /** Why there is no answer. */
  failed?: string | undefined;
}

export const longestQuestion = 300;
/** How many questions before it Claude gets with a new one. */
const remembered = 5;
const day = 86_400;
const hour = 3_600;
const steps = [hour, 3 * hour, 6 * hour];
const mostSections = 48;
/** All rows together, so that a question stays small however many queries there are. */
const mostRows = 2_000;

/** How many questions were asked within 24 hours, about any report. */
export function askedLately(directory: string, now: number): number {
  return listReports(directory)
    .flatMap((name) => loadQuestions(directory, name))
    .filter(({ asked }) => asked > now - day).length;
}

/** The counts of one query in sections that begin on the full hour. */
async function countSections(
  loki: LokiGroups,
  config: Config,
  query: Query,
  window: Window,
  rows: number,
  names: Set<string>,
) {
  const length = window.end - window.start;
  const step = steps.find((one) => length / one <= mostSections) ?? day;
  const first = (Math.floor(window.start / step) + 1) * step;
  const last = Math.ceil(window.end / step) * step;
  const sections = (last - first) / step + 1;
  const perSection = Math.max(
    1,
    Math.min(10, Math.floor(Math.min(rows, config.source.max_series) / sections)),
  );
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone: config.schedule.timezone,
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const lines = filteredLines(query, knownFilter(query, config.known));
  const all = await loki.groups(
    `sum(count_over_time(${lines} [${step}s]))`,
    ...([first, last, step] as const),
  );
  const totals = new Map(all[0]?.points);
  type Row = [...(string | PrivateValue)[], number];
  const isPrivate = (field: string) => config.queries.some((one) => one.private.includes(field));
  const counts: { title: string; at: Map<number, Row[]> }[] = [];
  for (const count of query.count) {
    const by = count.by.join(', ');
    const found = await loki.groups(
      `topk(${perSection}, sum by (${by}) (count_over_time(${lines} | keep ${by} [${step}s])))`,
      ...([first, last, step] as const),
    );
    const at = new Map<number, Row[]>();
    for (const { labels, points } of found) {
      const values = count.by.map((name) => clean(labels[name] ?? ''));
      if (values.every((value) => value === '')) continue;
      const shown = values.map((value, i) => {
        if (value === '' || !isPrivate(count.by[i]!)) return value;
        names.add(value);
        return new PrivateValue(value);
      });
      for (const [time, number] of points)
        at.set(time, [...(at.get(time) ?? []), [...shown, number]]);
    }
    for (const rows of at.values()) rows.sort((a, b) => Number(b.at(-1)) - Number(a.at(-1)));
    counts.push({ title: countTitle(config, query, count), at });
  }
  return {
    title: query.title ?? query.name,
    counts: query.count.map((count, i) => ({
      name: counts[i]!.title,
      by: count.by.map((field) => fieldName(config, query, field)),
    })),
    sections: Array.from({ length: sections }, (_, i) => first + i * step)
      .filter((end) => (totals.get(end) ?? 0) > 0)
      .map((end) => ({
        from: local.format((end - step) * 1_000),
        to: local.format(end * 1_000),
        lines: totals.get(end),
        top: Object.fromEntries(counts.map(({ title, at }) => [title, at.get(end) ?? []])),
      })),
  };
}

/**
 * Everything that Claude gets to answer a question: counts, no log lines.
 * @param names gets the private values that were found
 */
export async function dataForQuestion(
  report: Report,
  config: Config,
  loki: LokiGroups,
  earlier: Question[],
  log: (message: string) => void,
  names: Set<string>,
): Promise<unknown> {
  for (const value of privateValues(report, config)) names.add(value);
  for (const value of earlier.flatMap((one) => one.names ?? [])) names.add(value);
  const visible = visibleForClaude(report, config);
  const sections = visible.sections.flatMap((section) => {
    const query = config.queries.find(({ name }) => name === section.name);
    return query ? [{ query, window: section.window }] : [];
  });
  const counts = sections.reduce((sum, { query }) => sum + query.count.length, 0);
  const overTime: unknown[] = [];
  const missing = report.sections
    .filter(({ name }) => !sections.some(({ query }) => query.name === name))
    .map(({ title }) => title);
  for (const { query, window } of sections) {
    try {
      overTime.push(
        await countSections(loki, config, query, window, Math.floor(mostRows / counts), names),
      );
    } catch (error) {
      // The rest may still be enough for an answer.
      log(`Question, query ${query.name}: ${(error as Error).message}`);
      missing.push(query.title ?? query.name);
    }
  }
  const { status, headline, rating } = report;
  return {
    made: new Date(report.created * 1_000).toLocaleString('en-GB', {
      timeZone: config.schedule.timezone,
      dateStyle: 'full',
      timeStyle: 'short',
    }),
    summary: summaryForClaude(visible, config),
    rating: { status, headline, summary: rating?.summary, findings: rating?.findings },
    over_time: overTime,
    over_time_missing: missing,
    earlier: earlier
      .filter((one) => one.answer)
      .slice(-remembered)
      .map(({ question, answer }) => ({ question, answer })),
  };
}

export interface AskOptions {
  config: Config;
  secret: NonNullable<Secrets['claude']>;
  loki: LokiGroups;
  /** The name of the report and the report itself. */
  name: string;
  report: Report;
  question: string;
  now: number;
  log: (message: string) => void;
  /** Other than in the tests, the real one is used. */
  claudeCommand?: string | undefined;
}

/** Has questions answered one at a time, and keeps them with their answers. */
export class Questions {
  #open: { name: string; question: string } | undefined;

  /** The question that is being answered. */
  get open(): { name: string; question: string } | undefined {
    return this.#open;
  }

  /** Starts to answer. False if there is no question, another one is open or it is one too many. */
  ask(options: AskOptions): boolean {
    const { config, name, now } = options;
    const question = clean(options.question, longestQuestion);
    if (this.#open || question === '') return false;
    if (askedLately(config.storage.directory, now) >= config.claude.questions_per_day) return false;
    this.#open = { name, question };
    void this.#answer({ ...options, question }).finally(() => (this.#open = undefined));
    return true;
  }

  async #answer(options: AskOptions): Promise<void> {
    const { config, secret, loki, name, report, question, now, log } = options;
    const { directory } = config.storage;
    const done: Question = { asked: now, question };
    try {
      const earlier = loadQuestions(directory, name);
      const names = new Set<string>();
      const data = await dataForQuestion(report, config, loki, earlier, log, names);
      done.answer = await answer(question, data, {
        config: config.claude,
        secret,
        privacy: createPrivacy(config.privacy, [...names]),
        command: options.claudeCommand ?? (await claudeCode(directory, log)),
      });
      const told = done.answer.join('\n');
      const inAnswer = [...names].filter((name) => told.includes(name));
      if (inAnswer.length > 0) done.names = inAnswer;
    } catch (error) {
      done.failed = (error as Error).message;
      log(`Question: ${done.failed}`);
    }
    try {
      saveQuestions(directory, name, [...loadQuestions(directory, name), done]);
    } catch (error) {
      log(`The answer could not be saved: ${(error as Error).message}`);
    }
  }
}
