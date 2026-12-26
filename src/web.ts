// A small web interface to look things up: the last report, older ones and the logs.
// It only shows, except for the button that starts a report. Everything from logs is escaped, and the pages
// allow no scripts at all.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { clean } from './clean.ts';
import { type Config, queryFields } from './config.ts';
import { type Html, html } from './html.ts';
import type { LokiLines } from './loki.ts';
import {
  formatters,
  type Notable,
  outageText,
  type Report,
  type ReportCount,
  type ReportEntry,
} from './report.ts';
import { nextRun } from './schedule.ts';
import type { Runs } from './serve.ts';
import { listReports, loadAlerts, loadOutage, readReport } from './storage.ts';
import { linesQuery, quote } from './summary.ts';
import { type Severity, type Status, texts } from './texts.ts';

export interface WebOptions {
  config: Config;
  password?: string | undefined;
  loki: LokiLines;
  /** Without it there is no button to start a report. */
  runs?: Pick<Runs, 'busy' | 'request'>;
  now?: () => number;
}

const css = readFileSync(new URL('./web.css', import.meta.url), 'utf8');
const icons: Record<Status | Severity, string> = {
  ok: '✓',
  unrated: '–',
  attention: '!',
  critical: '!!',
  failed: '×',
  info: 'i',
  warning: '!',
};
const periods = [1, 6, 24, 72, 168];
const lineLimit = 200;

/** How often the page looks whether the report is ready, in seconds. */
const reloadAfter = 5;

class NotFound extends Error {}

/** The fields of a sent form; undefined if it is far bigger than ours. */
async function readForm(request: IncomingMessage): Promise<URLSearchParams | undefined> {
  let text = '';
  for await (const chunk of request) {
    text += String(chunk);
    if (text.length > 1_000) return undefined;
  }
  return new URLSearchParams(text);
}

export function createWeb({ config, password, loki, runs, now }: WebOptions): Server {
  const { language } = config.claude;
  const t = texts[language];
  const w = t.web;
  const clock = now ?? (() => Math.floor(Date.now() / 1_000));
  const { number, time } = formatters({ language, timezone: config.schedule.timezone });
  const directory = config.storage.directory;

  // Other web pages can send forms here, but cannot read this.
  const token = randomBytes(32).toString('base64url');

  function page(title: string, path: string, content: Html, reload = false): Html {
    const link = (href: string, name: string) =>
      html`<a href="${href}" ${href === path && html` aria-current="page"`}>${name}</a>`;
    return html`<!doctype html>
      <html lang="${language}">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          ${reload && html`<meta http-equiv="refresh" content="${String(reloadAfter)}" />`}
          <title>${title} · LogBrief</title>
          <link rel="icon" href="data:," />
          <link rel="stylesheet" href="/style.css" />
        </head>
        <body>
          <header>
            <nav class="bar">
              <strong>LogBrief</strong
              >${link('/', w.current)}${link('/reports', w.reports)}${link('/logs', w.logs)}
            </nav>
          </header>
          <main>${content}</main>
        </body>
      </html>`;
  }

  const state = (kind: Status | Severity, name: string) =>
    html`<span class="state ${kind}" data-icon="${icons[kind]}">${name}</span>`;

  /** Short values such as addresses stay on one line, long ones may break anywhere. */
  const cell = (value: string, after: Html | false = false) =>
    html`<td class="value${value.length <= 40 && ' short'}">${value || '–'}${after}</td>`;

  function countTable(count: ReportCount | { entries: ReportEntry[] }): Html {
    const names = [...new Set(count.entries.flatMap(({ fields }) => fields.map(([name]) => name)))];
    const bars = count.entries.length > 1;
    const highest = Math.max(...count.entries.map((entry) => entry.count));
    return html`<div class="wide">
      <table>
        <thead>
          <tr>
            ${names.map((name) => html`<th>${name}</th>`)}
            <th class="number">${w.count}</th>
            ${bars && html`<th class="share"></th>`}
          </tr>
        </thead>
        <tbody>
          ${count.entries.map((entry) => {
            const share = highest > 0 ? Math.max(0.5, (entry.count / highest) * 100) : 0;
            const values = new Map(entry.fields);
            return html`<tr>
              ${names.map((name, i) => cell(values.get(name) ?? '', i === 0 && entry.isNew && html` <span class="badge">${t.newMark}</span>`))}
              <td class="number">${number(entry.count)}</td>
              ${
                bars &&
                html`<td class="share">
                  <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                    <rect width="${share.toFixed(1)}" height="10" />
                  </svg>
                </td>`
              }
            </tr>`;
          })}
        </tbody>
      </table>
    </div>`;
  }

  function notable(heading: string, kind: string, list: Notable[]): Html[] {
    return [...new Set(list.map(({ title }) => title))].map((title) => {
      const entries = list
        .filter((one) => one.title === title)
        .map((one) => ({ ...one, isNew: false }));
      return html`<section class="card edge ${kind}">
        <h2>${heading}: ${title}</h2>
        ${countTable({ entries })}
      </section>`;
    });
  }

  function starter(busy: boolean): Html | false {
    if (!runs) return false;
    if (busy) return html`<p class="making" role="status">${w.making}</p>`;
    return html`<form method="post" action="/run">
      <input type="hidden" name="token" value="${token}" />
      <button>${w.make}</button>
    </form>`;
  }

  function reportView(report: Report, note?: string, action: Html | false = false): Html {
    const { rating } = report;
    const configured = new Set(config.queries.map(({ name }) => name));
    return html`<section class="card edge ${report.status}">
        ${state(report.status, t.status[report.status])}
        <h1>${report.headline}</h1>
        ${rating && html`<p>${rating.summary}</p>`}
        <p class="quiet">${w.reportOf(time(report.created))}${note && html` · ${note}`}</p>
        ${action}
      </section>
      ${notable(t.isNew, 'attention', report.alerts)}
      ${
        report.problems.length > 0 &&
        html`<section class="card edge attention">
          <h2>${t.problems}</h2>
          <ul>
            ${report.problems.map((problem) => html`<li>${problem}</li>`)}
          </ul>
        </section>`
      }
      ${
        rating &&
        html`<section class="card">
          <h2>${t.todo}</h2>
          ${
            rating.findings.length === 0
              ? html`<p>${report.status === 'ok' ? t.nothingTodo : '–'}</p>`
              : html`<ol class="findings">
                  ${rating.findings.map(
                    (finding) =>
                      html`<li>
                        ${state(finding.severity, finding.title)}
                        ${finding.detail && html`<p>${finding.detail}</p>`}
                        ${finding.action && html`<p class="action">→ ${finding.action}</p>`}
                      </li>`,
                  )}
                </ol>`
          }
        </section>`
      }
      ${notable(t.firstRun, 'info', report.baseline)}
      ${report.sections.map((section) => {
        const hours = Math.ceil((section.window.end - section.window.start) / 3_600);
        const period = periods.find((one) => one >= hours) ?? periods.at(-1)!;
        const extras = [
          `${time(section.window.start)} – ${time(section.window.end)}`,
          section.previousTotal !== undefined && t.previously(number(section.previousTotal)),
          section.known > 0 && t.leftOut(number(section.known)),
        ].filter(Boolean);
        return html`<section class="card">
          <div class="head">
            <h2>${section.title}</h2>
            ${configured.has(section.name) && html`<a href="/logs?${new URLSearchParams({ query: section.name, hours: String(period) }).toString()}">${w.showLines}</a>`}
          </div>
          <p class="total">${number(section.total)}</p>
          <p class="quiet">${extras.join(' · ')}</p>
          ${section.counts.map((count) => {
            if (count.entries.length === 0) return html``;
            const rest = count.different - count.entries.length;
            const [only, ...others] = new Set(
              count.entries.flatMap(({ fields }) => fields.map(([name]) => name)),
            );
            const named = only === count.title && others.length === 0;
            return html`${!named && html`<h3>${count.title}</h3>`}
            ${countTable(count)}${rest > 0 && html`<p class="quiet">${t.more(number(rest))}${count.otherNew > 0 && ` (${number(count.otherNew)} ${t.newMark})`}</p>`}`;
          })}
        </section>`;
      })}`;
  }

  function reports(): Html {
    const rows = listReports(directory).flatMap((name) => {
      const report = readReport(directory, name);
      return report ? [{ name, report }] : [];
    });
    if (rows.length === 0) return html`<p class="card">${w.noReport}</p>`;
    return html`<section class="card">
      <h1>${w.reports}</h1>
      <div class="wide">
        <table class="reports">
          <thead>
            <tr>
              <th>${w.time}</th>
              <th>${w.status}</th>
              <th>${w.result}</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(
              ({ name, report }) =>
                html`<tr>
                  <td class="time"><a href="/reports/${name}">${time(report.created)}</a></td>
                  <td>${state(report.status, t.status[report.status])}</td>
                  <td class="value">${report.headline}</td>
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
    </section>`;
  }

  async function logs(parameters: URLSearchParams): Promise<Html> {
    const wanted = parameters.get('query');
    const query = config.queries.find(({ name }) => name === wanted) ?? config.queries[0]!;
    const asked = Number(parameters.get('hours'));
    const hours = periods.includes(asked) ? asked : 24;
    const contains = clean(parameters.get('text') ?? '', 200);
    const fields = queryFields(query);

    let result: Html;
    try {
      // At the end, so that it also works for queries that change the line.
      const filter = contains ? ` |= ${quote(contains)}` : '';
      const end = clock();
      const lines = await loki.lines(
        linesQuery(query) + filter,
        end - hours * 3_600,
        end,
        lineLimit,
      );
      const heading = lines.length >= lineLimit ? w.newest : w.found;
      result =
        lines.length === 0
          ? html`<p>${w.noLines}</p>`
          : html`<p class="quiet">${heading(number(lines.length))}</p>
              <div class="wide">
                <table>
                  <thead>
                    <tr>
                      <th>${w.time}</th>
                      ${fields.map((field) => html`<th>${config.field_names[field] ?? field}</th>`)}
                      <th>${w.line}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${lines.map(
                      (line) =>
                        html`<tr>
                          <td class="time">${time(line.time)}</td>
                          ${fields.map((field) => cell(clean(line.labels[field] ?? '')))}
                          <td class="raw">${clean(line.text, 2_000)}</td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>`;
    } catch (error) {
      result = html`<p>${state('failed', (error as Error).message)}</p>`;
    }
    const option = (value: string | number, name: string, selected: boolean) =>
      html`<option value="${value}" ${selected && html` selected`}>${name}</option>`;
    return html`<section class="card">
        <h1>${w.logs}</h1>
        <form action="/logs">
          <label
            >${w.query}<select name="query">
              ${config.queries.map((one) => option(one.name, one.title ?? one.name, one === query))}
            </select></label
          >
          <label
            >${w.period}<select name="hours">
              ${periods.map((one) => option(one, one > 24 ? w.days(one / 24) : w.hours(one), one === hours))}
            </select></label
          >
          <label class="grow"
            >${w.contains}<input name="text" type="search" value="${contains}" maxlength="200"
          /></label>
          <button>${w.show}</button>
        </form>
      </section>
      <section class="card">${result}</section>`;
  }

  async function answer(url: URL): Promise<Html> {
    const path = url.pathname;
    if (path === '/') {
      const { time: at, timezone } = config.schedule;
      const next = w.nextRun(time(nextRun(clock(), at, timezone)));
      const busy = runs?.busy ?? false;
      const report = listReports(directory)
        .slice(0, 5)
        .map((name) => readReport(directory, name))
        .find((one) => one !== undefined);
      const outage = config.watch.silence !== undefined && loadOutage(directory);
      const warning =
        outage &&
        html`<section class="card edge attention">
          ${state('attention', t.status.attention)}
          <h1>${t.emptyHeadline}</h1>
          <p>${outageText(config, outage)}</p>
        </section>`;
      // Sent since that report, which may say that all is fine.
      const alerts = config.watch.alerts
        ? loadAlerts(directory).alerts.filter((one) => one.time > (report?.created ?? 0))
        : [];
      return page(
        w.current,
        path,
        html`${warning || ''}${notable(w.newSince, 'attention', alerts)}${
          report
            ? reportView(report, next, starter(busy))
            : html`<section class="card">
                <p>${w.noReport} ${next}</p>
                ${starter(busy)}
              </section>`
        }`,
        busy,
      );
    }
    if (path === '/reports') return page(w.reports, path, reports());
    if (path === '/logs') return page(w.logs, path, await logs(url.searchParams));
    const name = /^\/reports\/([\d_-]+)$/.exec(path)?.[1];
    const report = name && readReport(directory, name);
    if (!report) throw new NotFound();
    return page(w.reportOf(time(report.created)), '/reports', reportView(report));
  }

  const digest = (text: string) => createHash('sha256').update(text).digest();
  function mayEnter(request: IncomingMessage): boolean {
    if (!password) return true;
    const [scheme, value = ''] = (request.headers.authorization ?? '').split(' ');
    if (scheme?.toLowerCase() !== 'basic') return false;
    const given = Buffer.from(value, 'base64')
      .toString('utf8')
      .replace(/^[^:]*:/, '');
    return timingSafeEqual(digest(given), digest(password));
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    response.setHeader(
      'content-security-policy',
      "default-src 'none'; style-src 'self'; img-src data:; form-action 'self'; " +
        "base-uri 'none'; frame-ancestors 'none'",
    );
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('referrer-policy', 'no-referrer');
    response.setHeader('cache-control', 'no-store');
    const send = (status: number, type: string, body: string) => {
      response.writeHead(status, { 'content-type': `${type}; charset=utf-8` });
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    const starting = runs && request.method === 'POST' && request.url === '/run';
    if (!starting && request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('allow', 'GET, HEAD');
      return send(405, 'text/plain', 'Only GET');
    }
    if (!mayEnter(request)) {
      response.setHeader('www-authenticate', 'Basic realm="LogBrief", charset="UTF-8"');
      return send(401, 'text/plain', 'Password needed');
    }
    if (starting) {
      const given = (await readForm(request))?.get('token') ?? '';
      if (!timingSafeEqual(digest(given), digest(token)))
        return send(
          403,
          'text/html',
          page('403', '', html`<p class="card">${w.outdated}</p>`).text,
        );
      runs.request(clock());
      response.writeHead(303, { location: '/' });
      response.end();
      return;
    }
    // Only the path counts; a client may send anything as its address.
    const target = `http://logbrief${request.url?.startsWith('/') ? request.url : '/'}`;
    const url = URL.canParse(target) ? new URL(target) : undefined;
    if (url?.pathname === '/style.css') return send(200, 'text/css', css);
    try {
      if (!url) throw new NotFound();
      send(200, 'text/html', (await answer(url)).text);
    } catch (error) {
      if (!(error instanceof NotFound)) throw error;
      send(404, 'text/html', page('404', '', html`<p class="card">${w.notFound}</p>`).text);
    }
  }

  return createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      console.error(`${new Date().toISOString()} Web interface: ${(error as Error).stack}`);
      if (!response.headersSent) response.writeHead(500, { 'content-type': 'text/plain' });
      response.end('Error, see the log of LogBrief');
    });
  });
}

/** Starts listening, and fails if the port is taken. */
export async function startWeb(options: WebOptions, port: number): Promise<Server> {
  const server = createWeb(options);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, resolve);
  });
  return server;
}
