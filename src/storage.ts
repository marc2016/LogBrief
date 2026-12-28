// Keeps the reports and the state in the data directory.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { AlertState } from './alerts.ts';
import { writeWhole } from './compare.ts';
import type { Correction } from './corrections.ts';
import { reportName } from './delivery.ts';
import type { Question } from './questions.ts';
import type { Notable, Outage, Report, ReportSection } from './report.ts';

const reportFile = /^(\d{4}-\d{2}-\d{2}_\d{4}(?:_week)?)\.json$/;

export const statePath = (directory: string) => join(directory, 'state.json');

// Apart from the state, which another process may write during `logbrief run`.
const watchPath = (directory: string) => join(directory, 'watch.json');

/** The outage of the logs that was reported and still goes on, if there is one. */
export function loadOutage(directory: string): Outage | undefined {
  try {
    const { outage } = JSON.parse(readFileSync(watchPath(directory), 'utf8')) as {
      outage?: Outage;
    };
    return typeof outage?.since === 'number' ? { since: outage.since } : undefined;
  } catch {
    // Not there yet, or broken: at worst, an outage is reported a second time.
    return undefined;
  }
}

export function saveOutage(directory: string, outage: Outage | undefined): void {
  writeWhole(watchPath(directory), JSON.stringify({ version: 1, outage }));
}

// Written only by `logbrief serve`, like the outage.
const alertsPath = (directory: string) => join(directory, 'alerts.json');

/** What was checked and sent between the daily runs. */
export function loadAlerts(directory: string): AlertState {
  try {
    const state = JSON.parse(readFileSync(alertsPath(directory), 'utf8')) as AlertState;
    if (state.version === 1) return state;
  } catch {
    // Not there yet, or broken: at worst, something is sent a second time.
  }
  return { version: 1, sent: {}, alerts: [] };
}

export function saveAlerts(directory: string, state: AlertState): void {
  writeWhole(alertsPath(directory), JSON.stringify(state));
}

/** The bursts of the quiet hours that nobody has been told yet, for the daily report. */
export const heldBursts = (directory: string, lastRun: number): Notable[] =>
  loadAlerts(directory).alerts.flatMap(({ time, held, ...one }) =>
    held && one.within !== undefined && time > lastRun ? [one] : [],
  );

/** Whether the report with this name is a weekly one, which may be as old as a daily one. */
export const isWeekly = (name: string) => name.endsWith('_week');

/** The name under which a report is kept. */
export const savedName = (report: Report) =>
  `${reportName(report)}${report.kind === 'week' ? '_week' : ''}`;

export function saveReport(directory: string, report: Report): void {
  writeWhole(join(directory, 'reports', `${savedName(report)}.json`), JSON.stringify(report));
}

/** The names of the reports, the newest first. */
export function listReports(directory: string): string[] {
  let files: string[];
  try {
    files = readdirSync(join(directory, 'reports'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return files
    .flatMap((file) => reportFile.exec(file)?.[1] ?? [])
    .sort()
    .reverse();
}

/** Reads a report by its name; undefined if there is none or it cannot be read. */
export function readReport(directory: string, name: string): Report | undefined {
  if (!reportFile.test(`${name}.json`)) return undefined;
  try {
    const text = readFileSync(join(directory, 'reports', `${name}.json`), 'utf8');
    const report = JSON.parse(text) as Report;
    return report.version === 1 ? report : undefined;
  } catch {
    return undefined;
  }
}

/** Removes reports that are older than the given number of days. */
export function removeOldReports(directory: string, now: number, keepDays: number): void {
  const oldest = new Date((now - keepDays * 86_400) * 1_000).toISOString().slice(0, 10);
  for (const name of listReports(directory))
    if (name.slice(0, 10) < oldest) {
      rmSync(join(directory, 'reports', `${name}.json`));
      rmSync(questionsPath(directory, name), { force: true });
    }
}

const questionsPath = (directory: string, name: string) =>
  join(directory, 'questions', `${name}.json`);

/** The questions about a report with their answers, the oldest first. */
export function loadQuestions(directory: string, name: string): Question[] {
  if (!reportFile.test(`${name}.json`)) return [];
  try {
    const file = JSON.parse(readFileSync(questionsPath(directory, name), 'utf8')) as {
      version?: number;
      questions: Question[];
    };
    return file.version === 1 ? file.questions : [];
  } catch {
    return []; // Nobody has asked yet, or the file is broken.
  }
}

export function saveQuestions(directory: string, name: string, questions: Question[]): void {
  writeWhole(questionsPath(directory, name), JSON.stringify({ version: 1, questions }));
}

// One file for all, as they are kept longer than the reports that they are about.
const correctionsPath = (directory: string) => join(directory, 'corrections.json');

/** What was marked as wrong in the ratings of all reports. */
export function loadCorrections(directory: string): Correction[] {
  try {
    const file = JSON.parse(readFileSync(correctionsPath(directory), 'utf8')) as {
      version?: number;
      corrections: Correction[];
    };
    return file.version === 1 ? file.corrections : [];
  } catch {
    return []; // Nothing was marked yet, or the file is broken.
  }
}

export function saveCorrections(directory: string, corrections: Correction[]): void {
  writeWhole(correctionsPath(directory), JSON.stringify({ version: 1, corrections }));
}

export interface EarlierTotal {
  created: number;
  total: number;
}

const compareDays = 30;

/**
 * The totals of a query in the reports of the days before, oldest first. Of each day it is the
 * first report that covers about the same time.
 */
export function earlierTotals(
  directory: string,
  report: Report,
): (section: ReportSection) => EarlierTotal[] {
  const { created, timezone } = report;
  const oldest = reportName({ created: created - compareDays * 86_400, timezone });
  const today = reportName(report).slice(0, 10);
  const earlier = listReports(directory)
    .filter((name) => !isWeekly(name) && name >= oldest && name.slice(0, 10) < today)
    .reverse()
    .flatMap((name) => {
      const one = readReport(directory, name);
      return one ? [{ day: name.slice(0, 10), report: one }] : [];
    });
  const seconds = ({ window }: ReportSection) => window.end - window.start;
  return (section) => {
    const days = new Map<string, EarlierTotal>();
    for (const { day, report: one } of earlier) {
      const same = one.sections.find(({ name }) => name === section.name);
      if (!same || days.has(day)) continue;
      if (Math.abs(seconds(same) - seconds(section)) > seconds(section) * 0.1) continue;
      days.set(day, { created: one.created, total: same.total });
    }
    return [...days.values()];
  };
}
