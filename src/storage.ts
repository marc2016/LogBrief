// Keeps the reports and the state in the data directory.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { AlertState } from './alerts.ts';
import { writeWhole } from './compare.ts';
import { reportName } from './delivery.ts';
import type { Outage, Report } from './report.ts';

const reportFile = /^(\d{4}-\d{2}-\d{2}_\d{4})\.json$/;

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

export function saveReport(directory: string, report: Report): void {
  writeWhole(join(directory, 'reports', `${reportName(report)}.json`), JSON.stringify(report));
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
    if (name.slice(0, 10) < oldest) rmSync(join(directory, 'reports', `${name}.json`));
}
