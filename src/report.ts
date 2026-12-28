// Puts the report together. What is new and what failed is decided here and comes first;
// Claude's rating cannot remove it or make it look harmless.
import type { CertificateWarning } from './certificates.ts';
import type { Rating } from './claude.ts';
import { withoutLinks } from './clean.ts';
import type { ComparedQuery } from './compare.ts';
import { type Config, fieldName, type Query, queryFields } from './config.ts';
import { connectionsOf } from './connections.ts';
import { type FindOrigin, fullOriginText, type Origin, originText } from './origins.ts';
import { PrivateValue } from './privacy.ts';
import { type Guide, type Steps, stepTexts, targetOf } from './steps.ts';
import type { Timeline, Window } from './summary.ts';
import { type Language, type Status, texts } from './texts.ts';

export interface ReportEntry {
  /** Pairs of field name and value, without fields that are empty. */
  fields: [string, string][];
  count: number;
  isNew: boolean;
  /** Only in weekly reports. */
  week?: Development | undefined;
}

/** How the lines per day develop over a week. */
export interface Development {
  /** The average of this week. */
  perDay: number;
  /** The average of the week before, if enough of its days have logs. */
  before?: number | undefined;
  /** Clearly more or less than the week before. */
  trend?: 'more' | 'less' | undefined;
  /** Going up or down from day to day. */
  steady?: 'up' | 'down' | undefined;
}

export interface Day extends Window {
  /** Missing if there were no logs at all. */
  count?: number | undefined;
}

export interface ReportCount {
  title: string;
  entries: ReportEntry[];
  /** How many different values there are, shown or not. */
  different: number;
  /** New values that are not among the entries shown. */
  otherNew: number;
}

export interface ReportSection {
  name: string;
  title: string;
  window: Window;
  total: number;
  previousTotal?: number | undefined;
  known: number;
  /** Missing in reports from before there were graphs, and if Loki could not count it. */
  timeline?: Timeline | undefined;
  /** In a weekly report only the values that rose. */
  counts: ReportCount[];
  /** The instructions that fit what stands out in it. */
  steps?: Guide | undefined;
  /** Only in weekly reports: the days of both weeks, the oldest first. */
  week?: (Development & { days: Day[] }) | undefined;
}

export interface Notable extends ReportEntry {
  title: string;
  /** The name of the query. Missing in reports from before it was kept. */
  query?: string | undefined;
  /** Set if it is not new, but came this often within so many seconds. */
  within?: number | undefined;
  /** The names of fields that LogBrief added itself, and that Claude does not get. */
  added?: string[] | undefined;
  /** What to do about it. Only for what is new. */
  steps?: Steps | undefined;
}

/** Since when logs are missing, in seconds since 1970. */
export interface Outage {
  since: number;
}

export interface Report {
  version: 1;
  /** Set for a weekly report, and for a message between the reports: what it is about. */
  kind?: 'logs' | 'new' | 'test' | 'week' | undefined;
  /** The text of such a message. */
  note?: string | undefined;
  /** When it was made, in seconds since 1970. */
  created: number;
  language: Language;
  timezone: string;
  window: Window;
  status: Status;
  headline: string;
  /** New values of counts that are set to alert. */
  alerts: Notable[];
  /** Values of these counts in their first run. */
  baseline: Notable[];
  /** What reached a service from an address on the blocklist. Missing in older reports. */
  gotThrough?: Notable[] | undefined;
  /** Certificates that expire soon or could not be read. Missing in older reports. */
  certificates?: CertificateWarning[] | undefined;
  problems: string[];
  rating?: Rating | undefined;
  sections: ReportSection[];
  /** By address, as far as known. Missing in reports from before it was looked up. */
  origins?: Record<string, Origin> | undefined;
}

export interface QueryFailure {
  name: string;
  reason: string;
}

export type Draft = Omit<Report, 'status' | 'headline' | 'rating'>;

export const countTitle = (config: Config, query: Query, count: Query['count'][number]) =>
  count.title ?? count.by.map((field) => fieldName(config, query, field)).join(', ');

/** The values of an entry with the names of their fields, without empty ones. */
export const fieldsOf = (config: Config, query: Query, by: string[], values: string[]) =>
  by.flatMap((field, f): [string, string][] =>
    values[f] ? [[fieldName(config, query, field), values[f]]] : [],
  );

/** What to do about these values, if the query has instructions. */
export const stepsOf = (query: Query, by: string[], values: string[]): Steps | undefined =>
  query.steps && {
    guide: query.steps,
    target: targetOf(Object.fromEntries(by.map((field, f) => [field, values[f] ?? '']))),
  };

/** Everything but the rating. */
export function draftReport(
  config: Config,
  created: number,
  window: Window,
  results: readonly ComparedQuery[],
  failures: readonly QueryFailure[],
  findOrigin: FindOrigin = () => undefined,
): Draft {
  const t = texts[config.claude.language];
  const titleOf = (name: string) =>
    config.queries.find((query) => query.name === name)?.title ?? name;
  const draft: Draft = {
    version: 1,
    created,
    language: config.claude.language,
    timezone: config.schedule.timezone,
    window,
    alerts: [],
    baseline: [],
    gotThrough: [],
    problems: failures.map(({ name, reason }) => t.queryFailed(titleOf(name), reason)),
    sections: [],
  };
  for (const result of results) {
    const query = config.queries.find(({ name }) => name === result.name)!;
    const connections = connectionsOf(query);
    const from = connections?.kind === 'reached' ? connections.from : undefined;
    const withAddress = result.counts.filter(({ by }) => from !== undefined && by.includes(from));
    // The one that names the service as well says more.
    const access =
      withAddress.find(({ by }) => by.includes(connections?.to ?? '')) ?? withAddress[0];
    const counts = result.counts.map((count, i): ReportCount => {
      const settings = query.count[i]!;
      const title = countTitle(config, query, settings);
      const compared = settings.new !== 'ignore';
      const entries = count.entries.map((entry): ReportEntry => ({
        fields: fieldsOf(config, query, count.by, entry.values),
        count: entry.count,
        // If the last run did not get all values, those missing there are likely old.
        isNew: compared && entry.isNew && (settings.new === 'alert' || !count.uncertain),
      }));
      if (settings.new === 'alert') {
        const notable = entries.map((entry) => ({ title, query: query.name, ...entry }));
        draft.alerts.push(
          ...notable.flatMap((entry, e) => {
            if (!entry.isNew) return [];
            const { values } = count.entries[e]!;
            const steps = stepsOf(query, count.by, values);
            return [{ ...entry, ...(steps && { steps }) }];
          }),
        );
        if (count.first) draft.baseline.push(...notable);
      }
      if (count === access) {
        const place = count.by.indexOf(from!);
        const listed = entries.filter(
          (_, e) => findOrigin(count.entries[e]!.values[place] ?? '')?.listed,
        );
        const title = titleOf(result.name);
        draft.gotThrough!.push(...listed.map((entry) => ({ title, query: query.name, ...entry })));
      }
      const full = `${titleOf(result.name)}: ${title}`;
      if (count.truncated && compared) draft.problems.push(t.incomplete(full));
      if (count.without > 0 && count.entries.length === 0) draft.problems.push(t.noFields(full));
      return {
        title,
        entries: entries.slice(0, settings.top),
        different: entries.length,
        otherNew: entries.slice(settings.top).filter((entry) => entry.isNew).length,
      };
    });
    draft.sections.push({
      name: result.name,
      title: titleOf(result.name),
      window: result.window,
      total: result.total,
      previousTotal: result.previousTotal,
      known: result.known,
      timeline: result.timeline,
      counts,
      ...(query.steps && { steps: query.steps }),
    });
  }
  return draft;
}

// A value from the logs may also be "constructor" or the like.
const originIn = ({ origins }: Pick<Report, 'origins'>, value: string): Origin | undefined =>
  origins && Object.hasOwn(origins, value) ? origins[value] : undefined;

/** The origins of all addresses that are values in a report. */
export function originsOf(
  {
    alerts,
    baseline,
    gotThrough = [],
    sections,
  }: Pick<Report, 'alerts' | 'baseline' | 'gotThrough' | 'sections'>,
  find: FindOrigin,
): Record<string, Origin> {
  const entries = [
    ...alerts,
    ...baseline,
    ...gotThrough,
    ...sections.flatMap(({ counts }) => counts.flatMap((count) => count.entries)),
  ];
  const values = new Set(entries.flatMap(({ fields }) => fields.map(([, value]) => value)));
  return Object.fromEntries(
    [...values].flatMap((value) => {
      const origin = find(value);
      return origin ? [[value, origin]] : [];
    }),
  );
}

const rounded = (average: number) =>
  average < 10 ? Math.round(average * 10) / 10 : Math.round(average);

const development = ({ perDay, before, steady }: Development) => ({
  average_per_day: rounded(perDay),
  week_before_per_day: before === undefined ? null : rounded(before),
  ...(steady && { steadily: steady }),
});

/** A report without the queries that Claude does not get, and those that nobody knows any more. */
export function visibleForClaude<T extends Draft>(report: T, { queries }: Config): T {
  const isVisible = (name: string | undefined) =>
    queries.some((query) => query.name === name && query.claude);
  return {
    ...report,
    alerts: report.alerts.filter(({ query }) => isVisible(query)),
    baseline: report.baseline.filter(({ query }) => isVisible(query)),
    gotThrough: report.gotThrough?.filter(({ query }) => isVisible(query)),
    sections: report.sections.filter(({ name }) => isVisible(name)),
  };
}

/** Tells by the name shown whether a field is private, so in one query as in all others. */
function privateNames(config: Config): (name: string) => boolean {
  const namesOf = (fields: string[]) =>
    fields.flatMap((field) => config.queries.map((query) => fieldName(config, query, field)));
  const hidden = new Set(namesOf(config.queries.flatMap((query) => query.private)));
  const all = new Set(namesOf(config.queries.flatMap(queryFields)));
  // An older report may have names from before they were changed.
  return (name) => hidden.size > 0 && (hidden.has(name) || !all.has(name));
}

/** The values in a report that Claude must not get. */
export function privateValues(report: Draft, config: Config): string[] {
  const isPrivate = privateNames(config);
  const entries = [
    ...report.alerts,
    ...report.baseline,
    ...(report.gotThrough ?? []),
    ...report.sections.flatMap(({ counts }) => counts.flatMap((count) => count.entries)),
  ];
  return entries.flatMap(({ fields }) =>
    fields.flatMap(([name, value]) => (isPrivate(name) ? [value] : [])),
  );
}

/**
 * What Claude gets to see of it: counts, no log lines. Addresses are still in it, and the values
 * of private fields as PrivateValue. Country and provider depend on the configuration; whether an
 * address is the own one or on the blocklist is always included.
 */
export function summaryForClaude(draft: Draft, config: Config): unknown {
  const withOrigins = config.origin.claude;
  const isPrivate = privateNames(config);
  const origins = (fields: ReportEntry['fields']) =>
    fields.flatMap(([name, value]): [string, string][] => {
      if (isPrivate(name)) return [];
      const origin = originIn(draft, value);
      if (origin?.own) return [[`${name} (own)`, 'yes']];
      const text = origin && withOrigins && originText(origin, draft.language);
      return [
        ...(text ? [[`${name} (origin)`, text] as [string, string]] : []),
        ...(origin?.listed ? [[`${name} (blocklist)`, 'yes'] as [string, string]] : []),
      ];
    });
  const shown = ([name, value]: [string, string]) =>
    [name, isPrivate(name) ? new PrivateValue(value) : value] as const;
  const entry = ({ fields, count, isNew, week }: ReportEntry) => ({
    ...Object.fromEntries([...fields.map(shown), ...origins(fields)]),
    lines: count,
    ...(isNew ? { new: true } : {}),
    ...(week && development(week)),
  });
  if (draft.kind === 'week')
    return {
      weekly: true,
      problems: draft.problems,
      queries: draft.sections.map(({ title, week, counts, steps }) => ({
        title,
        ...(steps && { steps }),
        ...(week && development(week)),
        lines_per_day: week?.days.map(({ count }) => count ?? null),
        rising_values: counts.map((count) => ({
          by: count.title,
          how_many: count.different,
          top: count.entries.map(entry),
        })),
      })),
    };
  const notable = ({ added = [], ...one }: Notable) =>
    entry({ ...one, fields: one.fields.filter(([name]) => !added.includes(name)) });
  return {
    period_hours: Math.round((draft.window.end - draft.window.start) / 360) / 10,
    alerts: draft.alerts.slice(0, 50).map((one) => ({
      what: one.title,
      ...notable(one),
      ...(one.within !== undefined && { within_minutes: one.within / 60 }),
    })),
    reached_from_blocklist: (draft.gotThrough ?? [])
      .slice(0, 50)
      .map((one) => ({ query: one.title, ...entry(one) })),
    problems: draft.problems,
    queries: draft.sections.map((section) => ({
      title: section.title,
      ...(section.steps && { steps: section.steps }),
      total_lines: section.total,
      previous_total: section.previousTotal ?? null,
      known_lines_left_out: section.known,
      counts: section.counts.map((count) => ({
        by: count.title,
        different_values: count.different,
        new_values_not_listed: count.otherNew,
        top: count.entries.map(entry),
      })),
    })),
  };
}

const order: Status[] = ['ok', 'unrated', 'attention', 'critical', 'failed'];
const worse = (a: Status, b: Status) => (order.indexOf(a) >= order.indexOf(b) ? a : b);

/** What rises in a weekly report. */
export const risingOf = ({ sections }: Pick<Draft, 'sections'>): ReportSection[] =>
  sections.filter(
    ({ week, counts }) =>
      week?.trend === 'more' || week?.steady === 'up' || counts.some((one) => one.different > 0),
  );

/** Names what rises in a weekly report. */
function weekHeadline(draft: Draft): string {
  const rising = risingOf(draft);
  const t = texts[draft.language].week;
  return rising.length > 0 ? t.rising(rising.map(({ title }) => title)) : t.noTrends;
}

/** Keeps only instructions that belong to a query of the report, and each of them once. */
function withFittingSteps(rating: Rating, { alerts, sections }: Draft): Rating {
  const shown = new Set(alerts.map(({ steps }) => steps?.guide));
  const findings = rating.findings.map(({ steps, ...finding }) => {
    if (!steps || shown.has(steps) || !sections.some((one) => one.steps === steps)) return finding;
    shown.add(steps);
    return { ...finding, steps };
  });
  return { ...rating, findings };
}

function alertHeadline({ alerts, language }: Draft): string {
  const bursts = alerts.filter(({ within }) => within !== undefined).length;
  const t = texts[language];
  return bursts > 0 ? t.burstHeadline(bursts) : t.newHeadline(alerts.length);
}

function certificateHeadline(warnings: CertificateWarning[], { language, created }: Draft): string {
  const t = texts[language].certificates;
  const expiring = warnings.flatMap(({ expires }) => expires ?? []);
  if (expiring.length === 0) return t.unreadableHeadline;
  return expiring.some((time) => time <= created)
    ? t.expiredHeadline
    : t.expiringHeadline(expiring.length);
}

const shownDomains = 5;

/** A warning in words, such as: cloud.example.org: expires on 09/01, in 12 days. */
export function certificateText(
  { domains, expires, failure = '' }: CertificateWarning,
  report: Pick<Report, 'language' | 'timezone' | 'created'>,
): string {
  const t = texts[report.language];
  const { date, number } = formatters(report);
  const names = domains.slice(0, shownDomains).join(', ');
  const rest = domains.length - shownDomains;
  const who = rest > 0 ? `${names} ${t.more(number(rest))}` : names;
  if (expires === undefined) return `${who}: ${t.certificates.unreadable(failure)}`;
  const left = Math.floor((expires - report.created) / 86_400);
  return `${who}: ${expires <= report.created ? t.certificates.expired(date(expires)) : t.certificates.expires(date(expires), left)}`;
}

/** Adds the rating, or the reason why there is none. */
export function finishReport(
  draft: Draft,
  rating: Rating | { failed: string } | undefined,
): Report {
  const t = texts[draft.language];
  const report: Report = { ...draft, status: 'unrated', headline: t.numbersOnly };
  if (draft.kind === 'week') report.headline = weekHeadline(draft);
  if (rating && 'failed' in rating) {
    report.problems = [...draft.problems, t.claudeFailed(rating.failed)];
    report.headline = t.unratedHeadline;
  } else if (rating) {
    report.rating = withFittingSteps(rating, draft);
    report.status = rating.status;
    report.headline = rating.headline;
  }
  const calm = !rating || 'failed' in rating || rating.status === 'ok';
  if (report.certificates?.length) {
    report.status = worse(report.status, 'attention');
    if (calm) report.headline = certificateHeadline(report.certificates, draft);
  }
  if (report.alerts.length > 0) {
    report.status = worse(report.status, 'attention');
    if (calm) report.headline = alertHeadline(report);
  }
  if (report.problems.length > 0) report.status = worse(report.status, 'attention');
  return report;
}

/** The message when there is nothing to report on. */
export function failureReport(
  config: Config,
  created: number,
  window: Window,
  kind: 'empty' | 'failed',
  problems: string[],
): Report {
  const t = texts[config.claude.language];
  return {
    version: 1,
    created,
    language: config.claude.language,
    timezone: config.schedule.timezone,
    window,
    status: 'failed',
    headline: kind === 'empty' ? t.emptyHeadline : t.failedHeadline,
    alerts: [],
    baseline: [],
    problems: kind === 'empty' ? [t.empty, ...problems] : problems,
    sections: [],
  };
}

/** The message that logs stopped, or that they are back. It is sent, but not kept. */
export function outageMessage(
  config: Config,
  created: number,
  outage: Outage,
  now: { back: true } | { back: false; failure?: string | undefined },
): Report {
  const { language } = config.claude;
  const { timezone } = config.schedule;
  const t = texts[language];
  const since = formatters({ language, timezone }).time(outage.since);
  const message = now.back
    ? { headline: t.backHeadline, note: t.back(since) }
    : now.failure === undefined
      ? { headline: t.emptyHeadline, note: `${t.silentSince(since)} ${t.checkSender}` }
      : { headline: t.failedHeadline, note: `${t.unreadableSince(since)} ${now.failure}` };
  return {
    version: 1,
    kind: 'logs',
    created,
    language,
    timezone,
    window: { start: outage.since, end: created },
    status: now.back ? 'ok' : 'attention',
    ...message,
    alerts: [],
    baseline: [],
    problems: [],
    sections: [],
  };
}

/** The message that shows whether a way of delivery works. It is sent, but not kept. */
export function testMessage(config: Config, created: number): Report {
  const { language } = config.claude;
  const t = texts[language];
  return {
    version: 1,
    kind: 'test',
    created,
    language,
    timezone: config.schedule.timezone,
    window: { start: created, end: created },
    status: 'ok',
    headline: t.testHeadline,
    note: t.testNote,
    alerts: [],
    baseline: [],
    problems: [],
    sections: [],
  };
}

/** The message about new values between the daily reports. It is sent, but not kept. */
export function alertMessage(config: Config, draft: Draft): Report {
  // Only what is new; the numbers around it and their problems are for the daily report.
  const only = { ...draft, baseline: [], gotThrough: [], problems: [], sections: [] };
  const report: Report = { ...finishReport(only, undefined), kind: 'new' };
  if (config.claude.enabled) report.note = texts[draft.language].ratedLater;
  return report;
}

/**
 * The message about new values and what happened many times, with the latter on top.
 * @param held whether some of it waited for the end of the quiet hours
 */
export function noticeMessage(
  config: Config,
  window: Window,
  notables: readonly Notable[],
  held: boolean,
): Report {
  const isBurst = ({ within }: Notable) => within !== undefined;
  const alerts = [...notables.filter(isBurst), ...notables.filter((one) => !isBurst(one))];
  const draft = { ...draftReport(config, window.end, window, [], []), alerts };
  const report = alertMessage(config, draft);
  const notes = [held && texts[draft.language].heldBack, report.note].filter(Boolean);
  return { ...report, note: notes.join(' ') || undefined };
}

/** What a list of notable things is about, for its heading. */
export function notableTitle(language: Language, heading: string, one: Notable): string {
  const t = texts[language];
  return `${one.within === undefined ? heading : t.manyWithin(one.within / 60)}: ${one.title}`;
}

/** Names an outage that is still going on. */
export function outageText(config: Config, outage: Outage): string {
  const { language } = config.claude;
  const { time } = formatters({ language, timezone: config.schedule.timezone });
  return texts[language].silentSince(time(outage.since));
}

export function formatters(report: Pick<Report, 'language' | 'timezone'>) {
  const locale = report.language === 'de' ? 'de-DE' : 'en-GB';
  const number = new Intl.NumberFormat(locale);
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: report.timezone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: report.timezone,
    day: '2-digit',
    month: '2-digit',
  });
  const percent = new Intl.NumberFormat(locale, { style: 'percent', signDisplay: 'always' });
  return {
    number: (value: number) => number.format(value),
    average: (value: number) => number.format(rounded(value)),
    percent: (value: number) => percent.format(value),
    date: (seconds: number) => date.format(seconds * 1_000),
    time: (seconds: number) => time.format(seconds * 1_000),
  };
}

export function reportTitle({ kind, language, status }: Report): string {
  const t = texts[language];
  const name = kind === 'week' ? `LogBrief, ${t.week.name}` : 'LogBrief';
  return `${name}: ${kind === 'test' ? t.testTitle : t.status[status]}`;
}

/** The share by which something became more, or less if it is negative. */
export function changeOf(total: number, before: number | undefined): number | undefined {
  if (!before) return undefined;
  return Math.round((total / before - 1) * 100) / 100 || undefined;
}

/** The development in words, such as: 40 a day, week before: 20, +100%. */
export function describeWeek(
  { perDay, before, steady }: Development,
  report: Pick<Report, 'language' | 'timezone'>,
): string[] {
  const t = texts[report.language].week;
  const { average, percent } = formatters(report);
  const change = changeOf(perDay, before);
  return [
    t.perDay(average(perDay)),
    before !== undefined && t.before(average(before)),
    change !== undefined && percent(change),
    steady && t.steady[steady],
  ].filter((one) => typeof one === 'string');
}

const shownNotable = 20;

/** The report as plain text, the most important first. */
export function renderText(report: Report): string {
  const t = texts[report.language];
  const { number, time } = formatters(report);
  // Under the heading "Source", the word does not have to be in front of every address.
  const entry = ({ fields, count, week }: ReportEntry, title: string) => {
    const [first] = fields;
    const shown = (value: string) => {
      const origin = originIn(report, value);
      // Programs for messages and mails would let a stranger's address be tapped.
      const harmless = withoutLinks(value);
      return origin ? `${harmless} [${fullOriginText(origin, report.language)}]` : harmless;
    };
    const values =
      fields.length === 1 && first![0] === title
        ? shown(first![1])
        : fields.map(([name, value]) => `${name} ${shown(value)}`).join(', ');
    return `${values} (${week ? describeWeek(week, report).join(', ') : `${number(count)}×`})`;
  };
  const notable = (heading: string, mark: string, list: Notable[]) => {
    const titleOf = (one: Notable) => notableTitle(report.language, heading, one);
    return [...new Set(list.map(titleOf))].map((title) => {
      const all = list.filter((one) => titleOf(one) === title);
      const lines = all.slice(0, shownNotable).map((one) => `${mark} ${entry(one, one.title)}`);
      if (all.length > shownNotable) lines.push(`  ${t.more(number(all.length - shownNotable))}`);
      return [title, ...lines].join('\n');
    });
  };

  const blocks: string[] = [...notable(t.isNew.toUpperCase(), '!', report.alerts), report.headline];
  if (report.note) blocks.push(report.note);
  if (report.certificates?.length)
    blocks.push(
      [
        `${t.certificates.title}:`,
        ...report.certificates.map((one) => `- ${withoutLinks(certificateText(one, report))}`),
      ].join('\n'),
    );
  if (report.problems.length > 0)
    blocks.push(
      [`${t.problems}:`, ...report.problems.map((problem) => `- ${withoutLinks(problem)}`)].join(
        '\n',
      ),
    );
  if (report.rating) {
    blocks.push(report.rating.summary);
    const findings = report.rating.findings.map((finding, i) =>
      [
        `${i + 1}. [${t.severity[finding.severity]}] ${finding.title}`,
        finding.detail && `   ${finding.detail}`,
        finding.action && `   → ${finding.action}`,
      ]
        .filter(Boolean)
        .join('\n'),
    );
    if (findings.length > 0) blocks.push([`${t.todo}:`, ...findings].join('\n'));
    else if (report.status === 'ok') blocks.push(t.nothingTodo);
  }
  const instructions = (title: string, steps: readonly Steps[]) => {
    const lines = stepTexts(report.language, steps).map(
      (step, i) => `${i + 1}. ${withoutLinks(step)}`,
    );
    if (lines.length > 0) blocks.push([`${t.steps}, ${title}:`, ...lines].join('\n'));
  };
  const withSteps = report.alerts.flatMap(({ steps, title }) => (steps ? [{ steps, title }] : []));
  for (const title of new Set(withSteps.map((one) => one.title)))
    instructions(
      title,
      withSteps.filter((one) => one.title === title).map(({ steps }) => steps),
    );
  for (const { title, steps } of report.rating?.findings ?? [])
    if (steps) instructions(title, [{ guide: steps }]);
  blocks.push(...notable(t.gotThrough, '-', report.gotThrough ?? []));
  blocks.push(...notable(t.firstRun, '-', report.baseline));

  const period = ({ start, end }: Window) => `${time(start)} – ${time(end)}`;
  if (report.sections.length > 0) blocks.push(`${t.numbers}, ${period(report.window)}`);
  for (const section of report.sections) {
    const extras = [
      ...(section.week ? describeWeek(section.week, report) : []),
      section.previousTotal !== undefined && t.previously(number(section.previousTotal)),
      section.known > 0 && t.leftOut(number(section.known)),
      section.window.start !== report.window.start && period(section.window),
    ].filter(Boolean);
    const lines = [
      `${section.title}: ${number(section.total)}${extras.length > 0 ? ` (${extras.join(', ')})` : ''}`,
    ];
    for (const count of section.counts) {
      if (count.entries.length === 0) continue;
      lines.push(`  ${section.week ? t.week.more(count.title) : count.title}`);
      for (const one of count.entries)
        lines.push(`  - ${entry(one, count.title)}${one.isNew ? ` [${t.newMark}]` : ''}`);
      const rest = count.different - count.entries.length;
      if (rest > 0) {
        const news = count.otherNew > 0 ? ` (${number(count.otherNew)} ${t.newMark})` : '';
        lines.push(`    ${t.more(number(rest))}${news}`);
      }
    }
    blocks.push(lines.join('\n'));
  }
  return `${blocks.join('\n\n')}\n`;
}
