// Puts the report together. What is new and what failed is decided here and comes first;
// Claude's rating cannot remove it or make it look harmless.
import type { Rating } from './claude.ts';
import type { ComparedQuery } from './compare.ts';
import type { Config } from './config.ts';
import { connectionsOf } from './connections.ts';
import { type FindOrigin, fullOriginText, type Origin, originText } from './origins.ts';
import type { Timeline, Window } from './summary.ts';
import { type Language, type Status, texts } from './texts.ts';

export interface ReportEntry {
  /** Pairs of field name and value, without fields that are empty. */
  fields: [string, string][];
  count: number;
  isNew: boolean;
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
  counts: ReportCount[];
}

export interface Notable extends ReportEntry {
  title: string;
}

/** Since when logs are missing, in seconds since 1970. */
export interface Outage {
  since: number;
}

export interface Report {
  version: 1;
  /** Set for a message between the daily reports: what it is about. */
  kind?: 'logs' | 'new' | 'test' | undefined;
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

type Draft = Omit<Report, 'kind' | 'note' | 'status' | 'headline' | 'rating'>;

const countTitle = (config: Config, count: { by: string[]; title?: string | undefined }) =>
  count.title ?? count.by.map((field) => config.field_names[field] ?? field).join(', ');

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
      const title = countTitle(config, settings);
      const compared = settings.new !== 'ignore';
      const entries = count.entries.map((entry): ReportEntry => ({
        fields: count.by.flatMap((field, f): [string, string][] =>
          entry.values[f] ? [[config.field_names[field] ?? field, entry.values[f]]] : [],
        ),
        count: entry.count,
        // If the last run did not get all values, those missing there are likely old.
        isNew: compared && entry.isNew && (settings.new === 'alert' || !count.uncertain),
      }));
      if (settings.new === 'alert') {
        const notable = entries.map((entry) => ({ title, ...entry }));
        draft.alerts.push(...notable.filter((entry) => entry.isNew));
        if (count.first) draft.baseline.push(...notable);
      }
      if (count === access) {
        const place = count.by.indexOf(from!);
        const listed = entries.filter(
          (_, e) => findOrigin(count.entries[e]!.values[place] ?? '')?.listed,
        );
        const title = titleOf(result.name);
        draft.gotThrough!.push(...listed.map((entry) => ({ title, ...entry })));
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

/**
 * What Claude gets to see of it: counts, no log lines.
 * @param withOrigins whether that includes the country and provider of addresses; whether they
 * are the own one or on the blocklist is always included
 */
export function summaryForClaude(draft: Draft, withOrigins = false): unknown {
  const origins = (fields: ReportEntry['fields']) =>
    fields.flatMap(([name, value]): [string, string][] => {
      const origin = originIn(draft, value);
      if (origin?.own) return [[`${name} (own)`, 'yes']];
      const text = origin && withOrigins && originText(origin, draft.language);
      return [
        ...(text ? [[`${name} (origin)`, text] as [string, string]] : []),
        ...(origin?.listed ? [[`${name} (blocklist)`, 'yes'] as [string, string]] : []),
      ];
    });
  const entry = ({ fields, count, isNew }: ReportEntry) => ({
    ...Object.fromEntries([...fields, ...origins(fields)]),
    lines: count,
    ...(isNew ? { new: true } : {}),
  });
  return {
    period_hours: Math.round((draft.window.end - draft.window.start) / 360) / 10,
    alerts: draft.alerts.slice(0, 50).map((one) => ({ what: one.title, ...entry(one) })),
    reached_from_blocklist: (draft.gotThrough ?? [])
      .slice(0, 50)
      .map((one) => ({ query: one.title, ...entry(one) })),
    problems: draft.problems,
    queries: draft.sections.map((section) => ({
      title: section.title,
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

/** Adds the rating, or the reason why there is none. */
export function finishReport(
  draft: Draft,
  rating: Rating | { failed: string } | undefined,
): Report {
  const t = texts[draft.language];
  const report: Report = { ...draft, status: 'unrated', headline: t.numbersOnly };
  if (rating && 'failed' in rating) {
    report.problems = [...draft.problems, t.claudeFailed(rating.failed)];
    report.headline = t.unratedHeadline;
  } else if (rating) {
    report.rating = rating;
    report.status = rating.status;
    report.headline = rating.headline;
  }
  if (report.alerts.length > 0) {
    report.status = worse(report.status, 'attention');
    if (!rating || 'failed' in rating || rating.status === 'ok')
      report.headline = t.newHeadline(report.alerts.length);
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
  return {
    number: (value: number) => number.format(value),
    date: (seconds: number) => date.format(seconds * 1_000),
    time: (seconds: number) => time.format(seconds * 1_000),
  };
}

export function reportTitle({ kind, language, status }: Report): string {
  const t = texts[language];
  return `LogBrief: ${kind === 'test' ? t.testTitle : t.status[status]}`;
}

const shownNotable = 20;

/** The report as plain text, the most important first. */
export function renderText(report: Report): string {
  const t = texts[report.language];
  const { number, time } = formatters(report);
  // Under the heading "Source", the word does not have to be in front of every address.
  const entry = ({ fields, count }: ReportEntry, title: string) => {
    const [first] = fields;
    const shown = (value: string) => {
      const origin = originIn(report, value);
      return origin ? `${value} [${fullOriginText(origin, report.language)}]` : value;
    };
    const values =
      fields.length === 1 && first![0] === title
        ? shown(first![1])
        : fields.map(([name, value]) => `${name} ${shown(value)}`).join(', ');
    return `${values} (${number(count)}×)`;
  };
  const notable = (heading: string, mark: string, list: Notable[]) => {
    const titles = [...new Set(list.map(({ title }) => title))];
    return titles.map((title) => {
      const all = list.filter((one) => one.title === title);
      const lines = all.slice(0, shownNotable).map((one) => `${mark} ${entry(one, title)}`);
      if (all.length > shownNotable) lines.push(`  ${t.more(number(all.length - shownNotable))}`);
      return [`${heading}: ${title}`, ...lines].join('\n');
    });
  };

  const blocks: string[] = [...notable(t.isNew.toUpperCase(), '!', report.alerts), report.headline];
  if (report.note) blocks.push(report.note);
  if (report.problems.length > 0)
    blocks.push([`${t.problems}:`, ...report.problems.map((problem) => `- ${problem}`)].join('\n'));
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
  blocks.push(...notable(t.gotThrough, '-', report.gotThrough ?? []));
  blocks.push(...notable(t.firstRun, '-', report.baseline));

  const period = ({ start, end }: Window) => `${time(start)} – ${time(end)}`;
  if (report.sections.length > 0) blocks.push(`${t.numbers}, ${period(report.window)}`);
  for (const section of report.sections) {
    const extras = [
      section.previousTotal !== undefined && t.previously(number(section.previousTotal)),
      section.known > 0 && t.leftOut(number(section.known)),
      section.window.start !== report.window.start && period(section.window),
    ].filter(Boolean);
    const lines = [
      `${section.title}: ${number(section.total)}${extras.length > 0 ? ` (${extras.join(', ')})` : ''}`,
    ];
    for (const count of section.counts) {
      if (count.entries.length === 0) continue;
      lines.push(`  ${count.title}`);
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
