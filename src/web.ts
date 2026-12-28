// A small web interface: the last report, older ones, the logs and the settings. It changes
// nothing but the settings, which include what is known, and what is wrong in the ratings, starts
// reports, sends test messages and has Claude answer questions.
// Everything from logs is escaped, and the pages allow no scripts, except for the map, which
// allows only those of LogBrief.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
  type ServerResponse,
} from 'node:http';
import { isIP } from 'node:net';
import { Guard, isHomeName } from './access.ts';
import { readAddress } from './address.ts';
import { blocklistFailure } from './blocklist.ts';
import { clean } from './clean.ts';
import { fieldName, queryFields } from './config.ts';
import { connectionsOf, readConnections } from './connections.ts';
import { anchorOf, createCorrectionPages } from './correction-page.ts';
import { Html, html } from './html.ts';
import { createKnownPages, fieldsOf, type Row } from './known-page.ts';
import type { Loki, LokiGroups, LokiLines, LokiSeries } from './loki.ts';
import { mapData, mapFiles, mapPolicy, mapView } from './map-page.ts';
import { readLogo } from './logos.ts';
import { type FindOrigin, originsFailure, originText } from './origins.ts';
import { originsSince } from './own.ts';
import { isInternal } from './privacy.ts';
import { askedLately, longestQuestion, type Questions } from './questions.ts';
import {
  changeOf,
  type Day,
  certificateText,
  describeWeek,
  type Development,
  formatters,
  type Notable,
  notableTitle,
  outageText,
  type Report,
  type ReportCount,
  type ReportEntry,
  type ReportSection,
} from './report.ts';
import { nextRun } from './schedule.ts';
import type { Runs } from './serve.ts';
import { logoPicture, mayBeService, servicesIn } from './services.ts';
import type { Settings } from './settings.ts';
import { createSettingsPages } from './settings-page.ts';
import { stepTexts } from './steps.ts';
import {
  type EarlierTotal,
  earlierTotals,
  isWeekly,
  listReports,
  loadAlerts,
  loadQuestions,
  loadOutage,
  readReport,
  savedName,
} from './storage.ts';
import {
  countOverTime,
  linesQuery,
  quote,
  sectionsOf,
  type Timeline,
  type Window,
} from './summary.ts';
import { texts } from './texts.ts';
import * as ui from './ui.ts';

export interface WebOptions {
  settings: Settings;
  loki: Loki & LokiGroups & LokiLines & LokiSeries;
  /** Without it there is no button to start a report. */
  runs?: Pick<Runs, 'busy' | 'request'>;
  /** Without it nobody can ask Claude. */
  questions?: Questions;
  log?: (message: string) => void;
  /** Stays the same when the settings change, so that nobody gets new attempts by that. */
  guard?: Guard;
  /** Other than in the tests, the real one is used. */
  claudeCommand?: string;
  now?: () => number;
}

const css = readFileSync(new URL('./web.css', import.meta.url), 'utf8');
/** The icons of the browser tab and of the home screen of a phone. */
const logo = (name: string) => readFileSync(new URL(`./logo/${name}`, import.meta.url));
const icons = new Map([
  ['/icon.svg', { type: 'image/svg+xml', content: logo('icon.svg') }],
  ['/apple-touch-icon.png', { type: 'image/png', content: logo('touch-icon.png') }],
]);
const periods = [1, 6, 24, 72, 168];
const lineLimit = 200;
/** How far back the page of an address can look, in days. Loki may keep less. */
const addressPeriods = [1, 7, 30];
const isAddress = (text: string) => isIP(text) !== 0 && !text.includes('%');
/** With fewer days there is nothing to compare. */
const fewestDays = 3;

/** How often the page looks whether the report is ready, in seconds. */
const reloadAfter = 5;

const policy =
  "default-src 'none'; style-src 'self'; img-src 'self' data:; form-action 'self'; " +
  "base-uri 'none'; frame-ancestors 'none'";

class NotFound extends Error {}

// Other web pages can send forms here, but cannot read this. It stays the same when the
// settings change, so that open pages keep working.
const token = randomBytes(32).toString('base64url');

/** The fields of a sent form; undefined if it is far bigger than ours. */
async function readForm(request: IncomingMessage): Promise<URLSearchParams | undefined> {
  let text = '';
  for await (const chunk of request) {
    text += String(chunk);
    if (text.length > 500_000) return undefined;
  }
  return new URLSearchParams(text);
}

/** Answers the requests with the settings as they are now. */
export function createHandler(options: WebOptions): RequestListener {
  const { settings, loki, runs, questions, now, guard = new Guard(options.log) } = options;
  const { config, secrets } = settings;
  const password = secrets.web?.password;
  const { language } = config.claude;
  const t = texts[language];
  const w = t.web;
  const clock = now ?? (() => Math.floor(Date.now() / 1_000));
  const { number, average, percent, date, time } = formatters({
    language,
    timezone: config.schedule.timezone,
  });
  const directory = config.storage.directory;

  function page(title: string, path: string, content: Html, reload = false): Html {
    const link = (href: string, name: string) => ui.navLink(href, name, href === path);
    return html`<!doctype html>
      <html lang="${language}" class="scroll-pt-20 motion-safe:scroll-smooth">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          ${reload && html`<meta http-equiv="refresh" content="${String(reloadAfter)}" />`}
          <title>${title} · LogBrief</title>
          <link rel="icon" type="image/svg+xml" href="/icon.svg" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
          <meta name="apple-mobile-web-app-title" content="LogBrief" />
          <link rel="stylesheet" href="/style.css" />
        </head>
        <body class="min-h-svh antialiased">
          <header class="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
            <div
              class="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6"
            >
              <span class="flex items-center gap-2 font-semibold tracking-tight">
                ${ui.logo('size-7')}<span class="max-sm:sr-only">LogBrief</span></span
              >
              <nav class="flex items-center gap-1">
                ${link('/', w.current)}${link('/reports', w.reports)}${link('/map', t.map.name)}${link('/logs', w.logs)}
                ${ui.navLink(
                  '/settings',
                  html`${ui.icon('settings')}<span class="sr-only">${t.settings.title}</span>`,
                  path === '/settings',
                )}
              </nav>
            </div>
          </header>
          <main class="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4 sm:gap-6 sm:px-6 sm:py-8">
            ${content}
          </main>
        </body>
      </html>`;
  }

  const settingsPages = createSettingsPages(settings, token, () =>
    settings.findTemplates(loki, clock()),
  );
  const knownPages = createKnownPages(settings, token);
  const correctionPages = createCorrectionPages(settings, token);

  const message = (text: string) => ui.card(ui.cardContent(html`<p>${text}</p>`));

  const findService = servicesIn(config.services, directory);

  /** Short values such as IPv4 addresses stay on one line, long ones may break anywhere. */
  const valueCell = (
    findOrigin: FindOrigin,
    value: string,
    after: Html | false = false,
    withServices = false,
  ) => {
    const origin = findOrigin(value);
    const from = origin && originText(origin, language);
    const service = findService(value);
    const below = (text: string) =>
      html`<span class="block text-xs whitespace-normal text-muted-foreground">${text}</span>`;
    const shown = isAddress(value) ? ui.textLink(`/addresses/${value}`, value) : value || '–';
    const content = html`${shown}${after}${
      service && service.name !== value && below(service.name)
    }${from && below(from)}${
      origin?.listed && html`<span class="mt-1 block">${ui.state('warning', t.listed)}</span>`
    }`;
    return ui.tableCell(
      service || (withServices && mayBeService(value))
        ? html`<span class="flex items-center gap-3"
            >${ui.serviceTile(service)}<span class="min-w-0">${content}</span></span
          >`
        : content,
      value.length <= 24
        ? 'whitespace-nowrap'
        : value.length <= 40
          ? 'min-w-40 wrap-anywhere'
          : 'min-w-48 wrap-anywhere',
    );
  };

  const namesOf = (entries: ReportEntry[]) => [
    ...new Set(entries.flatMap(({ fields }) => fields.map(([name]) => name))),
  ];

  /** The averages and the change, which on a phone is below them. */
  function weekCells(week: Development): Html {
    const right = 'text-right whitespace-nowrap tabular-nums';
    const change = trend(week.perDay, week.before) || steadyBadge(week);
    const below = change && html`<span class="mt-1 block sm:hidden">${change}</span>`;
    return html`${ui.tableCell(html`${average(week.perDay)}${below}`, right)}
    ${ui.tableCell(week.before === undefined ? '–' : average(week.before), right)}
    ${ui.tableCell(change || '', `max-sm:hidden ${right}`)}`;
  }

  /** Whether an entry of a report is known by now, and the link to mark it. */
  function markOf(
    queryName: string | undefined,
    entry: ReportEntry & Pick<Notable, 'added'>,
    from: string,
  ) {
    const query = config.queries.find(({ name }) => name === queryName);
    const inLines = entry.fields.filter(([name]) => !entry.added?.includes(name));
    const values = query && fieldsOf(config, query, inLines);
    return query && values ? knownPages.mark({ query, values, from }) : undefined;
  }

  /** @param from the place of the table, to come back to after marking something in it */
  function countTable(
    findOrigin: FindOrigin,
    entries: (ReportEntry & Pick<Notable, 'query' | 'added'>)[],
    from: string,
  ): Html {
    const names = namesOf(entries);
    const weekly = entries.some(({ week }) => week);
    const bars = !weekly && entries.length > 1;
    // Next to known services, the others get a picture as well, so that all are in line.
    const withServices = new Set(
      entries.flatMap(({ fields }) =>
        fields.filter(([, value]) => findService(value)).map(([name]) => name),
      ),
    );
    const highest = Math.max(...entries.map((entry) => entry.count));
    const marks = entries.map((entry) => markOf(entry.query, entry, from));
    const hasLinks = marks.some((mark) => mark?.link);
    const share = 'hidden w-1/3 min-w-20 sm:table-cell';
    return ui.table(
      html`${names.map((name) => ui.headCell(name))}${
        weekly
          ? html`${[w.perDay, w.before].map((name) => ui.headCell(name, 'text-right'))}${ui.headCell('', 'max-sm:hidden')}`
          : ui.headCell(w.count, 'text-right')
      }${bars && ui.headCell('', share)}${hasLinks && ui.headCell('')}`,
      entries.map((entry, row) => {
        const mark = marks[row];
        const values = new Map(entry.fields);
        const state = mark?.known
          ? html` ${ui.badge(t.known.mark)}`
          : entry.isNew && html` ${ui.badge(t.newMark, 'attention')}`;
        const size = highest > 0 ? Math.max(1, (entry.count / highest) * 100) : 0;
        return html`<tr>
          ${names.map((name, i) => valueCell(findOrigin, values.get(name) ?? '', i === 0 && state, withServices.has(name)))}
          ${
            entry.week
              ? weekCells(entry.week)
              : ui.tableCell(number(entry.count), 'text-right whitespace-nowrap tabular-nums')
          }
          ${bars && ui.tableCell(ui.bar(size), share)}
          ${hasLinks && ui.tableCell(mark?.link || '', 'w-9 text-right')}
        </tr>`;
      }),
    );
  }

  const stepList = (steps: readonly string[]) =>
    html`<ol class="mt-2 grid list-decimal gap-2 pl-5">
      ${steps.map((step) => html`<li class="wrap-anywhere">${step}</li>`)}
    </ol>`;

  function notable(
    heading: string,
    kind: ui.Kind,
    list: Notable[],
    findOrigin: FindOrigin,
    from: string,
    note?: string,
  ): Html[] {
    const titleOf = (one: Notable) => notableTitle(language, heading, one);
    return [...new Set(list.map(titleOf))].map((title) => {
      const entries = list
        .filter((one) => titleOf(one) === title)
        .map((one) => ({ ...one, isNew: false }));
      const steps = stepTexts(
        language,
        entries.flatMap((one) => one.steps ?? []),
      );
      const name = html`<span class="flex items-center gap-3"
        >${ui.medal(kind)}<span>${title}</span></span
      >`;
      return ui.card(
        html`${ui.cardHeader(name, note)}${ui.cardContent(countTable(findOrigin, entries, from))}${
          steps.length > 0 &&
          ui.cardContent(
            html`<div class="mx-2 rounded-lg bg-muted px-4 py-3 text-sm">
              <h3 class="font-medium">${t.steps}</h3>
              ${stepList(steps)}
            </div>`,
          )
        }`,
        kind === 'attention' ? 'border-amber-500/50' : '',
      );
    });
  }

  function starter(busy: boolean): Html | false {
    if (!runs || settings.problems.length > 0) return false;
    if (busy)
      return html`<p class="flex items-center gap-2 text-sm font-medium" role="status">
        ${ui.icon('loader-circle', 'size-4 motion-safe:animate-spin')}${w.making}
      </p>`;
    return html`<form method="post" action="/run">
      <input type="hidden" name="token" value="${token}" />
      ${ui.button(html`${ui.icon('play')}${w.make}`)}
    </form>`;
  }

  const steadyBadge = ({ steady }: Development): Html | false =>
    steady !== undefined && ui.badge(t.week.steady[steady]);

  /** How much more or less it is than before. */
  function trend(total: number, before: number | undefined): Html | false {
    const change = changeOf(total, before);
    if (change === undefined) return false;
    return ui.badge(
      html`${ui.icon(change > 0 ? 'trending-up' : 'trending-down', 'size-3')}${percent(change)}`,
    );
  }

  function countView(
    count: ReportCount,
    query: string,
    alone: boolean,
    findOrigin: FindOrigin,
    from: string,
  ): Html {
    if (count.entries.length === 0) return html``;
    const rest = count.different - count.entries.length;
    const [only, ...others] = namesOf(count.entries);
    const weekly = count.entries.some(({ week }) => week);
    const named = only === count.title && others.length === 0;
    return html`<div class="min-w-0 ${(alone || others.length > 0) && 'lg:col-span-2'}">
      ${(weekly || !named) && html`<h3 class="mb-1 px-2 text-sm font-medium">${weekly ? t.week.more(count.title) : count.title}</h3>`}
      ${countTable(
        findOrigin,
        count.entries.map((entry) => ({ ...entry, query })),
        from,
      )}
      ${
        rest > 0 &&
        html`<p class="mt-2 px-2 text-sm text-muted-foreground">
          ${t.more(number(rest))}${count.otherNew > 0 && ` (${number(count.otherNew)} ${t.newMark})`}
        </p>`
      }
    </div>`;
  }

  function timelineGraph(title: string, timeline: Timeline, window: Window): Html {
    const middle = (window.start + window.end) / 2;
    return ui.graph({
      title,
      columns: sectionsOf(timeline, window).map(({ start, end }, i) => ({
        name: `${time(start)} – ${time(end)}`,
        count: timeline.counts[i]!,
      })),
      marks: [window.start, middle, window.end].map((at, i) => ({ at: i * 50, name: time(at) })),
      number,
      table: { show: w.asTable, name: w.time, count: w.count },
    });
  }

  /** The days of both weeks next to each other. */
  function weeksGraph(days: Day[]): Html {
    const middle = days.length / 2;
    const known = days.findIndex(({ count }) => count !== undefined);
    const shown = days.slice(Math.max(known, 0));
    return ui.graph({
      title: w.linesOfWeeks,
      columns: shown.map(({ start, end, count }, i) => ({
        name: `${time(start)} – ${time(end)}${count === undefined ? ` (${w.noLogs})` : ''}`,
        count: count ?? 0,
        pale: i < shown.length - middle,
      })),
      places: days.length,
      marks: [days[0]!.start, days[middle]!.start, days.at(-1)!.end].map((at, i) => ({
        at: i * 50,
        name: date(at),
      })),
      number,
      table: { show: w.asTable, name: w.time, count: w.count },
    });
  }

  /** The totals of the days before next to this one. */
  function earlierGraph(earlier: EarlierTotal[], now: EarlierTotal): Html | false {
    const all = [...earlier, now];
    if (all.length < fewestDays || all.every(({ total }) => total === 0)) return false;
    const places = Math.max(all.length, 14);
    return ui.graph({
      title: w.earlier,
      columns: all.map((one) => ({
        name: time(one.created),
        count: one.total,
        pale: one !== now,
      })),
      places,
      marks: [
        { at: (1 - all.length / places) * 100, name: date(all[0]!.created) },
        { at: 100, name: date(now.created) },
      ],
      number,
      table: { show: w.asTable, name: w.time, count: w.count },
    });
  }

  function sectionView(
    section: ReportSection,
    id: string,
    configured: boolean,
    created: number,
    earlier: EarlierTotal[],
    findOrigin: FindOrigin,
    path: string,
  ): Html {
    const { timeline, total, week } = section;
    const graphs = [
      week && weeksGraph(week.days),
      timeline && timelineGraph(w.linesPer(timeline.step), timeline, section.window),
      earlierGraph(earlier, { created, total }),
    ].filter((one) => one instanceof Html);
    const hours = Math.ceil((section.window.end - section.window.start) / 3_600);
    const period = periods.find((one) => one >= hours) ?? periods.at(-1)!;
    const search = new URLSearchParams({ query: section.name, hours: String(period) });
    const description = [
      `${time(section.window.start)} – ${time(section.window.end)}`,
      section.known > 0 && t.leftOut(number(section.known)),
      week?.steady && t.week.steady[week.steady],
    ].filter(Boolean);
    const filled = section.counts.filter(({ entries }) => entries.length > 0);
    return html`<div id="${id}">
      ${ui.card(
        html`${ui.cardHeader(
          section.title,
          description.join(' · '),
          configured &&
            ui.linkButton(
              `/logs?${search.toString()}`,
              html`${w.showLines}${ui.icon('arrow-right')}`,
            ),
        )}${graphs.length > 0 && ui.cardContent(graphs, week ? '' : 'grid gap-6 lg:grid-cols-2 lg:gap-x-10')}${
          filled.length > 0 &&
          ui.cardContent(
            filled.map((count) =>
              countView(count, section.name, filled.length === 1, findOrigin, `${path}#${id}`),
            ),
            'grid gap-6 lg:grid-cols-2 lg:gap-x-10',
          )
        }`,
      )}
    </div>`;
  }

  const nameOf = ({ kind, created }: Report) =>
    kind === 'week' ? w.weekOf(time(created)) : w.reportOf(time(created));

  /** The questions about a report with their answers, and the form for another one. */
  function questionsView(report: Report, reloading: boolean): Html | false {
    const name = savedName(report);
    const asked = loadQuestions(directory, name);
    const open = questions?.open;
    const limit = config.claude.questions_per_day;
    const canAsk = questions && secrets.claude && limit > 0 && report.sections.length > 0;
    if (!canAsk && asked.length === 0) return false;
    const entry = (question: string, content: Html) =>
      html`<li class="grid gap-2 text-sm">
        <h3 class="text-base leading-snug font-medium wrap-anywhere">${question}</h3>
        ${content}
      </li>`;
    const answering = html`<p class="flex items-center gap-2 font-medium" role="status">
      ${ui.icon('loader-circle', 'size-4 motion-safe:animate-spin')}${w.answering}
    </p>`;
    // A page that reloads itself would lose what somebody types.
    const form = () => {
      if (askedLately(directory, clock()) >= limit)
        return html`<p class="text-sm text-muted-foreground">${w.enoughAsked(number(limit))}</p>`;
      return html`<form method="post" action="/ask" class="grid gap-3">
        <input type="hidden" name="token" value="${token}" />
        <input type="hidden" name="report" value="${name}" />
        <div class="grid items-end gap-4 sm:grid-cols-[1fr_auto]">
          ${ui.label(
            w.question,
            html`<input
              name="question"
              required
              maxlength="${String(longestQuestion)}"
              placeholder="${w.questionExample}"
              autocomplete="off"
              class="${ui.field}"
            />`,
          )}
          ${ui.button(w.send)}
        </div>
        <p class="text-sm text-muted-foreground">${w.askNote}</p>
      </form>`;
    };
    const here = open?.name === name;
    return html`<div id="questions">
      ${ui.card(
        html`${ui.cardHeader(w.ask)}
        ${ui.cardContent(
          html`${
            (asked.length > 0 || here) &&
            html`<ol class="grid gap-6">
              ${asked.map((one) =>
                entry(
                  one.question,
                  one.answer
                    ? html`${one.answer.map((text) => html`<p class="wrap-anywhere">${text}</p>`)}`
                    : html`<p class="wrap-anywhere text-muted-foreground">
                        ${w.unanswered(one.failed ?? '–')}
                      </p>`,
                ),
              )}
              ${here && entry(open.question, answering)}
            </ol>`
          }
          ${canAsk && !here && (open ? html`<p class="text-sm text-muted-foreground">${w.answeringOther}</p>` : !reloading && form())}`,
          'grid gap-6',
        )}`,
      )}
    </div>`;
  }

  /** @param path where the report is shown */
  function reportView(
    report: Report,
    path: string,
    note?: string,
    action: Html | false = false,
    reloading = false,
  ): Html {
    const { rating } = report;
    // Looked up when the page is shown, so that older reports have it as well.
    const findOrigin = originsSince(config, report.window.start);
    // Where the heading already says that all are listed.
    const withoutMark: FindOrigin = (address) => ({ ...findOrigin(address), listed: false });
    const weekly = report.kind === 'week';
    const earlier = weekly ? () => [] : earlierTotals(directory, report);
    const configured = new Set(config.queries.map(({ name }) => name));
    return html`${ui.card(html`
      ${ui.cardContent(
        html`${ui.medal(report.status, true)}
          <div id="${anchorOf('rating')}" class="grid min-w-0 gap-2">
            ${ui.state(report.status, t.status[report.status])}
            <h1 class="text-xl leading-tight font-semibold tracking-tight text-balance sm:text-2xl">
              ${report.headline}
            </h1>
            ${rating && html`<p class="text-muted-foreground">${rating.summary}</p>`}
            ${rating && correctionPages.mark(report, 'rating')}
            ${report.note && html`<p class="text-sm text-muted-foreground">${report.note}</p>`}
          </div>`,
        'flex flex-col gap-4 sm:flex-row',
      )}
      ${ui.cardContent(
        html`<p class="text-sm text-muted-foreground">
            ${nameOf(report)}${note && html` · ${note}`}
          </p>
          ${action}`,
        'flex flex-wrap items-center justify-between gap-3 border-t pt-5',
      )}
    `)}
    ${notable(t.isNew, 'attention', report.alerts, findOrigin, path)}
    ${
      report.certificates?.length &&
      ui.alert(
        'attention',
        t.certificates.title,
        html`<ul class="grid list-disc gap-1 pl-4">
          ${report.certificates.map(
            (one) => html`<li class="wrap-anywhere">${certificateText(one, report)}</li>`,
          )}
        </ul>`,
      )
    }
    ${
      report.problems.length > 0 &&
      ui.alert(
        'attention',
        t.problems,
        html`<ul class="grid list-disc gap-1 pl-4">
          ${report.problems.map((problem) => html`<li class="wrap-anywhere">${problem}</li>`)}
        </ul>`,
      )
    }
    ${
      rating &&
      ui.card(
        html`${ui.cardHeader(t.todo)}
        ${ui.cardContent(
          rating.findings.length === 0
            ? html`<p class="text-sm text-muted-foreground">
                ${report.status === 'ok' ? t.nothingTodo : '–'}
              </p>`
            : html`<ol class="grid gap-5">
                ${rating.findings.map(
                  (finding, i) =>
                    html`<li id="${anchorOf(i)}" class="flex gap-3">
                      ${ui.medal(finding.severity)}
                      <div class="grid min-w-0 flex-1 gap-1 pt-1 text-sm">
                        <h3 class="text-base leading-snug font-medium">
                          <span class="sr-only">${t.severity[finding.severity]}: </span
                          >${finding.title}
                        </h3>
                        ${finding.detail && html`<p class="text-muted-foreground">${finding.detail}</p>`}
                        ${
                          finding.action &&
                          html`<p class="mt-2 flex gap-2 rounded-lg bg-muted px-3 py-2 font-medium">
                            ${ui.icon('arrow-right', 'mt-0.5 size-4')}<span>${finding.action}</span>
                          </p>`
                        }
                        ${
                          finding.steps &&
                          html`<details class="mt-1">
                            <summary class="cursor-pointer font-medium">${t.steps}</summary>
                            ${stepList(stepTexts(language, [{ guide: finding.steps }]))}
                          </details>`
                        }
                        ${correctionPages.mark(report, i)}
                      </div>
                    </li>`,
                )}
              </ol>`,
        )}`,
      )
    }
    ${questionsView(report, reloading)}
    ${notable(t.gotThrough, 'warning', report.gotThrough ?? [], withoutMark, path, t.gotThroughNote)}
    ${notable(t.firstRun, 'info', report.baseline, findOrigin, path)}
    ${
      report.sections.length > 0 &&
      html`<div class="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3 sm:gap-6">
        ${report.sections.map((section, i) =>
          ui.numberCard(
            `#numbers-${i}`,
            section.title,
            number(section.total),
            section.week
              ? trend(section.week.perDay, section.week.before)
              : trend(section.total, section.previousTotal),
            section.week
              ? describeWeek({ ...section.week, steady: undefined }, report)
                  .slice(0, 2)
                  .join(', ')
              : section.previousTotal === undefined
                ? w.count
                : t.previously(number(section.previousTotal)),
          ),
        )}
      </div>`
    }
    ${report.sections.map((section, i) =>
      sectionView(
        section,
        `numbers-${i}`,
        configured.has(section.name),
        report.created,
        earlier(section),
        findOrigin,
        path,
      ),
    )}`;
  }

  const isAnswering = (report: Report) => questions?.open?.name === savedName(report);

  /** Starts to answer a sent question, and returns the page on which the answer appears. */
  function ask(form: URLSearchParams): string {
    const name = form.get('report') ?? '';
    const report = readReport(directory, name);
    if (!report) return '/';
    if (questions && secrets.claude && report.sections.length > 0)
      questions.ask({
        config,
        secret: secrets.claude,
        loki,
        name,
        report,
        question: form.get('question') ?? '',
        now: clock(),
        log: options.log ?? (() => {}),
        claudeCommand: options.claudeCommand,
      });
    return `/reports/${name}#questions`;
  }

  function reportList(names: string[]): Html | false {
    const rows = names.flatMap((name) => {
      const report = readReport(directory, name);
      return report ? [{ name, report }] : [];
    });
    if (rows.length === 0) return false;
    return html`<ul class="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
      ${rows.map(
        ({ name, report }) =>
          html`<li>
            <a
              href="/reports/${name}"
              class="flex items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-accent/50 focus-visible:bg-accent sm:gap-4 sm:px-6"
            >
              ${ui.medal(report.status)}
              <span class="grid min-w-0 flex-1 gap-0.5">
                <span class="font-medium wrap-anywhere">${report.headline}</span>
                <span class="text-sm text-muted-foreground tabular-nums"
                  >${report.kind === 'week' ? nameOf(report) : time(report.created)} ·
                  ${t.status[report.status]}</span
                >
              </span>
              <span class="text-muted-foreground">${ui.icon('chevron-right')}</span>
            </a>
          </li>`,
      )}
    </ul>`;
  }

  function reports(): Html {
    const list = reportList(listReports(directory));
    if (!list) return message(w.noReport);
    return html`<h1 class="text-2xl font-semibold tracking-tight">${w.reports}</h1>
      ${correctionPages.card()}${list}`;
  }

  async function logs(parameters: URLSearchParams): Promise<Html> {
    const wanted = parameters.get('query');
    const query = config.queries.find(({ name }) => name === wanted) ?? config.queries[0];
    if (!query)
      return html`<h1 class="text-2xl font-semibold tracking-tight">${w.logs}</h1>
        ${message(t.noQueries)}`;
    const asked = Number(parameters.get('hours'));
    const hours = periods.includes(asked) ? asked : 24;
    const contains = clean(parameters.get('text') ?? '', 200);
    const fields = queryFields(query);

    let result: Html;
    try {
      // At the end, so that it also works for queries that change the line.
      const filter = contains ? ` |= ${quote(contains)}` : '';
      const wantedLines = linesQuery(query) + filter;
      const end = clock();
      const window = { start: end - hours * 3_600, end };
      const [lines, timeline] = await Promise.all([
        loki.lines(wantedLines, window.start, window.end, lineLimit),
        // The lines are what matters here; without the counts there is no graph.
        countOverTime(loki, wantedLines, window).catch(() => undefined),
      ]);
      const all = timeline?.counts.reduce((sum, count) => sum + count, 0) ?? 0;
      const graph =
        timeline &&
        all > 0 &&
        ui.card(
          html`${ui.cardHeader(w.overTime, w.found(number(all)))}
          ${ui.cardContent(timelineGraph(w.linesPer(timeline.step), timeline, window))}`,
        );
      const findOrigin = originsSince(config, window.start);
      const here = new URLSearchParams({ query: query.name, hours: String(hours), text: contains });
      const device = connectionsOf(query)?.from;
      const marks = lines.map(({ labels }) => {
        const values = new Map(fields.map((field) => [field, clean(labels[field] ?? '')]));
        const chosen = device && values.get(device) ? [device] : undefined;
        const row: Row = { query, values, from: `/logs?${here}`, chosen };
        return knownPages.mark(row);
      });
      const hasLinks = marks.some(({ link }) => link);
      const heading = lines.length >= lineLimit ? w.newest : w.found;
      result =
        lines.length === 0
          ? message(w.noLines)
          : html`${graph}${ui.card(
              html`${ui.cardHeader(heading(number(lines.length)))}
              ${ui.cardContent(
                ui.table(
                  [
                    w.time,
                    ...fields.map((field) => fieldName(config, query, field)),
                    w.line,
                    ...(hasLinks ? [''] : []),
                  ].map((name) => ui.headCell(name)),
                  lines.map(
                    (line, row) =>
                      html`<tr class="max-sm:flex max-sm:flex-wrap max-sm:py-1">
                        ${ui.tableCell(
                          html`${time(line.time)}${marks[row]!.known && html` ${ui.badge(t.known.mark)}`}`,
                          'whitespace-nowrap tabular-nums',
                        )}
                        ${fields.map((field) => valueCell(findOrigin, clean(line.labels[field] ?? '')))}
                        ${ui.tableCell(
                          clean(line.text, 2_000),
                          'font-mono max-sm:order-last max-sm:w-full max-sm:pt-0 sm:min-w-72 text-xs leading-5 wrap-anywhere text-muted-foreground',
                        )}
                        ${hasLinks && ui.tableCell(marks[row]!.link || '', marks[row]!.link ? 'max-sm:ml-auto' : 'max-sm:hidden')}
                      </tr>`,
                  ),
                  // On a phone the line is below its fields instead of far to the right.
                  'max-sm:block max-sm:[&_tbody]:block max-sm:[&_thead]:hidden',
                ),
              )}`,
            )}`;
    } catch (error) {
      result = ui.alert(
        'failed',
        t.failedHeadline,
        html`<p class="wrap-anywhere">${(error as Error).message}</p>`,
      );
    }
    const option = (value: string | number, name: string, selected: boolean) =>
      html`<option value="${value}" ${selected && html` selected`}>${name}</option>`;
    return html`<h1 class="text-2xl font-semibold tracking-tight">${w.logs}</h1>
      ${ui.card(
        ui.cardContent(
          html`<form action="/logs" class="grid items-end gap-4 sm:grid-cols-[auto_auto_1fr_auto]">
            ${ui.label(
              w.query,
              ui.select(
                'query',
                config.queries.map((one) => option(one.name, one.title ?? one.name, one === query)),
              ),
            )}
            ${ui.label(
              w.period,
              ui.select(
                'hours',
                periods.map((one) =>
                  option(one, one > 24 ? w.days(one / 24) : w.hours(one), one === hours),
                ),
              ),
            )}
            ${ui.label(
              w.contains,
              html`<input
                name="text"
                type="search"
                value="${contains}"
                maxlength="200"
                class="${ui.field}"
              />`,
            )}
            ${ui.button(html`${ui.icon('search')}${w.show}`)}
          </form>`,
        ),
      )}
      ${result}`;
  }

  /** Everything about one address, from all queries. */
  async function addressView(address: string, parameters: URLSearchParams): Promise<Html> {
    const asked = Number(parameters.get('days'));
    const days = addressPeriods.includes(asked) ? asked : 7;
    const end = clock();
    const window = { start: end - days * 86_400, end };
    const { sections, failures } = await readAddress(loki, config, address, window);
    const findOrigin = originsSince(config, window.start);
    const origin = findOrigin(address);
    const service = findService(address);
    const about = [
      service && service.name !== address && service.name,
      origin ? originText(origin, language) : isInternal(address) && t.map.lan,
    ].filter(Boolean);
    const fact = (name: string, value: string) =>
      html`<div class="grid gap-1">
        <dt class="text-muted-foreground">${name}</dt>
        <dd class="font-medium tabular-nums">${value}</dd>
      </div>`;
    const hours = String(Math.min(days * 24, periods.at(-1)!));
    return html`${ui.card(html`
      ${ui.cardContent(
        html`${ui.serviceTile(service)}
          <div class="grid min-w-0 gap-1">
            <h1
              class="text-xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-2xl"
            >
              ${address}
            </h1>
            ${about.length > 0 && html`<p class="text-muted-foreground">${about.join(' · ')}</p>`}
            ${origin?.listed && ui.state('warning', t.listed)}
          </div>`,
        'flex items-start gap-4',
      )}
      ${
        sections.length > 0 &&
        ui.cardContent(
          html`<dl class="flex flex-wrap gap-x-10 gap-y-3 text-sm">
            ${fact(t.address.first, time(Math.min(...sections.map(({ first }) => first))))}
            ${fact(t.address.last, time(Math.max(...sections.map(({ last }) => last))))}
          </dl>`,
        )
      }
      ${ui.cardContent(
        html`<nav aria-label="${w.period}" class="-mx-2 flex gap-1 sm:-mx-3">
            ${addressPeriods.map((one) =>
              ui.navLink(
                `/addresses/${address}?days=${one}`,
                one === 1 ? w.hours(24) : w.days(one),
                one === days,
              ),
            )}
          </nav>
          <p class="text-sm text-muted-foreground">${t.address.note}</p>`,
        'grid gap-3 border-t pt-5',
      )}
    `)}
    ${
      failures.length > 0 &&
      ui.alert(
        'attention',
        t.problems,
        html`<ul class="grid list-disc gap-1 pl-4">
          ${failures.map(
            ({ query, reason }) =>
              html`<li class="wrap-anywhere">
                ${t.queryFailed(query.title ?? query.name, reason)}
              </li>`,
          )}
        </ul>`,
      )
    }
    ${sections.length === 0 && failures.length === 0 && message(t.address.nothing)}
    ${
      sections.length > 0 &&
      html`<div class="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-3 sm:gap-6">
        ${sections.map((section, i) =>
          ui.numberCard(
            `#numbers-${i}`,
            section.title,
            number(section.total),
            false,
            t.address.lastAt(time(section.last)),
          ),
        )}
      </div>`
    }
    ${sections.map((section, i) => {
      const { name, title, first, last, timeline, counts } = section;
      const search = new URLSearchParams({ query: name, hours, text: address });
      return html`<div id="numbers-${i}">
        ${ui.card(
          html`${ui.cardHeader(
            title,
            first === last ? time(first) : `${time(first)} – ${time(last)}`,
            ui.linkButton(
              `/logs?${search.toString()}`,
              html`${w.showLines}${ui.icon('arrow-right')}`,
            ),
          )}
          ${ui.cardContent(timelineGraph(w.linesPer(timeline.step), timeline, window))}
          ${
            counts.length > 0 &&
            ui.cardContent(
              // Without the column of the address, a row says too little to be marked as known.
              counts.map((count) => countView(count, '', counts.length === 1, findOrigin, '')),
              'grid gap-6 lg:grid-cols-2 lg:gap-x-10',
            )
          }`,
        )}
      </div>`;
    })}`;
  }

  async function answer(url: URL): Promise<Html> {
    const path = url.pathname;
    if (path === '/') {
      const { time: at, timezone } = config.schedule;
      const next = w.nextRun(time(nextRun(clock(), at, timezone)));
      const busy = runs?.busy ?? false;
      const names = listReports(directory);
      const report = names
        .filter((name) => !isWeekly(name))
        .slice(0, 5)
        .map((name) => readReport(directory, name))
        .find((one) => one !== undefined);
      // It comes together with a daily one, which would hide it.
      const lastWeek = names
        .filter(isWeekly)
        .slice(0, 1)
        .find((name) => clock() - (readReport(directory, name)?.created ?? 0) < 86_400);
      const outage = config.watch.silence !== undefined && loadOutage(directory);
      const warning =
        outage &&
        ui.alert('attention', t.emptyHeadline, html`<p>${outageText(config, outage)}</p>`);
      const failure = config.origin.enabled && originsFailure(directory);
      const noOrigins =
        failure &&
        ui.alert(
          'attention',
          t.noOrigins,
          html`<p class="wrap-anywhere">${t.originsFailed(failure)}</p>`,
        );
      const unmarked = config.blocklist.enabled && blocklistFailure(directory);
      const noBlocklist =
        unmarked &&
        ui.alert(
          'attention',
          t.noBlocklist,
          html`<p class="wrap-anywhere">${t.blocklistFailed(unmarked)}</p>`,
        );
      // Sent since that report, which may say that all is fine.
      const alerts = config.watch.alerts
        ? loadAlerts(directory).alerts.filter((one) => one.time > (report?.created ?? 0))
        : [];
      const newSince = notable(
        w.newSince,
        'attention',
        alerts,
        originsSince(config, report?.created ?? 0),
        path,
      );
      return page(
        w.current,
        path,
        html`${settingsPages.waiting()}${warning || ''}${noOrigins || ''}${noBlocklist || ''}${newSince}${lastWeek && reportList([lastWeek])}${
          report
            ? reportView(report, path, next, starter(busy), busy)
            : ui.card(
                ui.cardContent(
                  html`<p>${w.noReport} ${next}</p>
                    ${starter(busy)}`,
                  'grid gap-4',
                ),
              )
        }`,
        busy || (report && isAnswering(report)),
      );
    }
    const settingsPage = settingsPages.show(path, url.searchParams.has('saved'));
    if (settingsPage) return page(settingsPage.title, '/settings', settingsPage.content);
    if (path === '/known') {
      const form = knownPages.show(url.searchParams);
      if (!form) throw new NotFound();
      return page(t.known.title, path, form);
    }
    if (path === '/correct') {
      const form = correctionPages.show(url.searchParams);
      if (!form) throw new NotFound();
      return page(t.corrections.title, '/reports', form);
    }
    if (path === '/corrections')
      return page(t.corrections.name, '/reports', correctionPages.list());
    if (path === '/reports') return page(w.reports, path, reports());
    if (path === '/map') {
      const hasQueries = config.queries.some((query) => connectionsOf(query) !== undefined);
      return page(t.map.name, path, mapView(language, hasQueries));
    }
    if (path === '/logs') return page(w.logs, path, await logs(url.searchParams));
    const address = /^\/addresses\/([\da-f:.]+)$/i.exec(path)?.[1];
    if (address && isAddress(address))
      return page(address, '', await addressView(address, url.searchParams));
    const name = /^\/reports\/([\d_-]+(?:_week)?)$/.exec(path)?.[1];
    const report = name && readReport(directory, name);
    if (!report) throw new NotFound();
    return page(nameOf(report), '/reports', reportView(report, path), isAnswering(report));
  }

  let kept: { time: number; data: Promise<string> } | undefined;
  /** The data of the map. Several looks within a minute ask Loki only once. */
  function connections(): Promise<string> {
    const now = clock();
    if (!kept || now - kept.time >= 60 || now < kept.time) {
      const findOrigin = originsSince(config, now - 86_400);
      const data = readConnections(loki, config, now, findOrigin).then((found) => {
        if (found.failures.length > 0) kept = undefined;
        const failure = config.origin.enabled && originsFailure(directory);
        return mapData(found, {
          problem: failure ? `${t.noOrigins}. ${t.originsFailed(failure)}` : undefined,
          language,
          timezone: config.schedule.timezone,
          serviceOf: findService,
          time: (seconds) =>
            new Date(seconds * 1_000).toLocaleTimeString(language === 'de' ? 'de-DE' : 'en-GB', {
              timeZone: config.schedule.timezone,
              hour: '2-digit',
              minute: '2-digit',
            }),
        });
      });
      data.catch(() => (kept = undefined));
      kept = { time: now, data };
    }
    return kept.data;
  }

  const digest = (text: string) => createHash('sha256').update(text).digest();
  /** Whether a request has the password, or for how many seconds none is looked at. */
  function mayEnter(request: IncomingMessage): boolean | number {
    if (!password) return true;
    const [scheme, value = ''] = (request.headers.authorization ?? '').split(' ');
    if (scheme?.toLowerCase() !== 'basic') return false;
    const address = request.socket.remoteAddress ?? '';
    const wait = guard.waitFor(address, clock());
    if (wait > 0) return wait;
    const given = Buffer.from(value, 'base64')
      .toString('utf8')
      .replace(/^[^:]*:/, '');
    const hash = digest(given);
    if (timingSafeEqual(hash, digest(password))) return true;
    guard.wrong(address, hash.toString('hex'), clock());
    return false;
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.setHeader('content-security-policy', policy);
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('referrer-policy', 'no-referrer');
    response.setHeader('cache-control', 'no-store');
    const send = (status: number, type: string, body: string) => {
      response.writeHead(status, { 'content-type': `${type}; charset=utf-8` });
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    const address = request.url ?? '';
    const starting = runs && address === '/run';
    const asking = questions && address === '/ask';
    const sent =
      request.method === 'POST' &&
      (starting ||
        asking ||
        (password &&
          (settingsPages.takes(address) ||
            knownPages.takes(address) ||
            correctionPages.takes(address))));
    if (!sent && request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('allow', 'GET, HEAD');
      return send(405, 'text/plain', 'Only GET');
    }
    // Browsers ask for the icons without the password, and they say nothing.
    const icon = icons.get(request.url ?? '');
    if (icon) {
      // The icon of the tab has its own styles, for light and dark.
      response.setHeader(
        'content-security-policy',
        "default-src 'none'; style-src 'unsafe-inline'",
      );
      response.setHeader('cache-control', 'public, max-age=86400');
      response.writeHead(200, { 'content-type': icon.type });
      response.end(request.method === 'HEAD' ? undefined : icon.content);
      return;
    }
    // With a password, a page from elsewhere gets nothing, because it does not know it.
    if (!password && !isHomeName(request.headers.host))
      return send(421, 'text/plain', w.foreignName);
    const entry = mayEnter(request);
    if (typeof entry === 'number') {
      response.setHeader('retry-after', String(entry));
      return send(429, 'text/plain', w.tooManyPasswords(entry));
    }
    if (!entry) {
      response.setHeader('www-authenticate', 'Basic realm="LogBrief", charset="UTF-8"');
      return send(401, 'text/plain', 'Password needed');
    }
    if (sent) {
      const form = await readForm(request);
      const given = form?.get('token') ?? '';
      if (!form || !timingSafeEqual(digest(given), digest(token)))
        return send(403, 'text/html', page('403', '', message(w.outdated)).text);
      let location = '/';
      if (starting) runs.request(clock());
      else if (asking) location = ask(form);
      else if (knownPages.takes(address)) {
        const result = knownPages.take(form);
        if ('content' in result)
          return send(422, 'text/html', page(t.known.title, '', result.content).text);
        location = result.location;
      } else if (correctionPages.takes(address)) {
        const result = correctionPages.take(form);
        if ('content' in result)
          return send(422, 'text/html', page(t.corrections.title, '/reports', result.content).text);
        location = result.location;
      } else {
        const result = await settingsPages.take(address, form);
        if ('content' in result)
          return send(
            result.status ?? 422,
            'text/html',
            page(result.title, '/settings', result.content).text,
          );
        location = result.location;
      }
      response.writeHead(303, { location });
      response.end();
      return;
    }
    // Only the path counts; a client may send anything as its address.
    const target = `http://logbrief${request.url?.startsWith('/') ? request.url : '/'}`;
    const url = URL.canParse(target) ? new URL(target) : undefined;
    if (url?.pathname === '/style.css') return send(200, 'text/css', css);
    const file = mapFiles.get(url?.pathname ?? '');
    if (file) return send(200, file.type, file.body);
    if (url?.pathname === '/map.json') return send(200, 'application/json', await connections());
    if (url?.pathname === '/map') response.setHeader('content-security-policy', mapPolicy + policy);
    const logo = /^\/logos\/([a-z0-9.-]+)$/.exec(url?.pathname ?? '')?.[1] ?? '';
    const own = readLogo(directory, logo);
    if (own) {
      // It is from elsewhere. Opened on its own, an SVG could otherwise do more than a picture.
      response.setHeader(
        'content-security-policy',
        "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      );
      response.setHeader('cache-control', 'private, max-age=300');
      response.writeHead(200, { 'content-type': own.type });
      response.end(request.method === 'HEAD' ? undefined : own.content);
      return;
    }
    const picture = logoPicture(logo);
    if (picture) {
      response.setHeader('cache-control', 'private, max-age=86400');
      return send(200, 'image/svg+xml', picture);
    }
    try {
      if (!url) throw new NotFound();
      send(200, 'text/html', (await answer(url)).text);
    } catch (error) {
      if (!(error instanceof NotFound)) throw error;
      send(404, 'text/html', page('404', '', message(w.notFound)).text);
    }
  }

  return (request, response) => {
    handle(request, response).catch((error: unknown) => {
      console.error(`${new Date().toISOString()} Web interface: ${(error as Error).stack}`);
      if (!response.headersSent) response.writeHead(500, { 'content-type': 'text/plain' });
      response.end('Error, see the log of LogBrief');
    });
  };
}

/** Starts listening, and fails if the port is taken. */
export async function startWeb(handler: RequestListener, port: number): Promise<Server> {
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, resolve);
  });
  return server;
}
