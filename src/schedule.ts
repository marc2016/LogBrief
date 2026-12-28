// When the next run is due, by the clock of a time zone.
const day = 86_400;

/** The clock of a time zone at a moment, as if it were UTC, in seconds. */
function clock(seconds: number, timezone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(seconds * 1_000)
      .map(({ type, value }) => [type, Number(value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
  const { year, month, day: date, hour, minute, second } = parts;
  return Date.UTC(year, month - 1, date, hour, minute, second) / 1_000;
}

/** The moment when the clock of a time zone shows a time; later if the clock skips it. */
function moment(shown: number, timezone: string): number {
  const offsets = [shown - day, shown + day].map((near) => clock(near, timezone) - near);
  const fitting = offsets
    .map((offset) => shown - offset)
    .filter((seconds) => clock(seconds, timezone) === shown);
  return fitting.length > 0 ? Math.min(...fitting) : shown - Math.min(...offsets);
}

function runs(around: number, time: string, timezone: string): number[] {
  const [hours, minutes] = time.split(':').map(Number) as [number, number];
  const midnight = Math.floor(clock(around, timezone) / day) * day;
  return [-1, 0, 1, 2].map((days) =>
    moment(midnight + days * day + hours * 3_600 + minutes * 60, timezone),
  );
}

/** The first run after a moment, in seconds since 1970. */
export function nextRun(after: number, time: string, timezone: string): number {
  return runs(after, time, timezone).find((run) => run > after)!;
}

/** The last run that was due at a moment. */
export function lastRun(at: number, time: string, timezone: string): number {
  return runs(at, time, timezone).findLast((run) => run <= at)!;
}

/** Whether a moment is in the hours from one time of day to another one, also over midnight. */
export const isBetween = (at: number, from: string, to: string, timezone: string): boolean =>
  nextRun(at, to, timezone) < nextRun(at, from, timezone);

export const weekdays = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;
export type Weekday = (typeof weekdays)[number];

const weekdayOf = (seconds: number, timezone: string): Weekday =>
  weekdays[new Date(clock(seconds, timezone) * 1_000).getUTCDay()]!;

/** The first run after a moment that is on this day of the week. */
export function nextWeekly(after: number, on: Weekday, time: string, timezone: string): number {
  let run = nextRun(after, time, timezone);
  while (weekdayOf(run, timezone) !== on) run = nextRun(run, time, timezone);
  return run;
}

/** The last run on this day of the week that was due at a moment. */
export function lastWeekly(at: number, on: Weekday, time: string, timezone: string): number {
  let run = lastRun(at, time, timezone);
  while (weekdayOf(run, timezone) !== on) run = lastRun(run - 1, time, timezone);
  return run;
}
