import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import type { AlertState } from '../src/alerts.ts';
import type { LokiLines } from '../src/loki.ts';
import type { Report } from '../src/report.ts';
import { Runs } from '../src/serve.ts';
import { saveAlerts, saveOutage, saveReport } from '../src/storage.ts';
import { Settings } from '../src/settings.ts';
import { createHandler } from '../src/web.ts';
import { temporary } from './helpers.ts';

const nbsp = '\u00a0';
const evil = '<script>alert(1)</script>';
const created = Date.UTC(2026, 0, 2, 6) / 1_000;

function report(more: Partial<Report> = {}): Report {
  return {
    version: 1,
    created,
    language: 'de',
    timezone: 'Europe/Berlin',
    window: { start: created - 86_400, end: created },
    status: 'ok',
    headline: 'Alles ruhig',
    alerts: [],
    baseline: [],
    problems: [],
    rating: { status: 'ok', headline: 'Alles ruhig', summary: 'Nichts los.', findings: [] },
    sections: [
      {
        name: 'blocked',
        title: 'Geblockt',
        window: { start: created - 86_400, end: created },
        total: 1_234,
        previousTotal: 1_000,
        known: 5,
        counts: [
          {
            title: 'Quelle',
            entries: [{ fields: [['Quelle', evil]], count: 1_200, isNew: true }],
            different: 12,
            otherNew: 2,
          },
        ],
      },
    ],
    ...more,
  };
}

async function open(
  context: TestContext,
  options: {
    password?: string;
    reports?: Report[];
    lines?: LokiLines['lines'];
    outage?: number;
    runs?: Runs;
    alerts?: AlertState['alerts'];
  } = {},
) {
  const directory = temporary();
  const path = join(directory, 'config.yaml');
  writeFileSync(
    path,
    `
source: { url: 'http://loki:3100', heartbeat: '{job="fw"}' }
watch: { silence: 1h }
queries:
  - { name: blocked, title: Geblockt, logql: '{job="fw"}', parse: { regex: 'SRC=(?P<src>\\S+)' } }
field_names: { src: Quelle }
schedule: { timezone: Europe/Berlin }
claude: { language: de }
storage: { directory: ${directory} }
web: {}
`,
  );
  const env = { ANTHROPIC_API_KEY: 'k', WEB_PASSWORD: options.password };
  const settings = new Settings(path, env);
  for (const one of options.reports ?? []) saveReport(directory, one);
  if (options.alerts) saveAlerts(directory, { version: 1, sent: {}, alerts: options.alerts });
  if (options.outage) saveOutage(directory, { since: options.outage });
  const handler = createHandler({
    settings,
    loki: { lines: options.lines ?? (async () => []) },
    ...(options.runs && { runs: options.runs }),
    now: () => created + 3_600,
  });
  const server = createServer(handler).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => server.close());
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return async (path: string, init?: RequestInit) => {
    const response = await fetch(address + path, init);
    return { status: response.status, headers: response.headers, body: await response.text() };
  };
}

test('the start page has the last report and says that nothing has to be done', async (context) => {
  const get = await open(context, {
    reports: [report({ created: created - 86_400, headline: 'Gestern' }), report()],
  });
  const { status, body, headers } = await get('/');
  assert.equal(status, 200);
  for (const text of [
    'Alles in Ordnung',
    'Alles ruhig',
    'Nichts zu tun.',
    '1.234',
    'vorher: 1.000',
    `+23${nbsp}%`,
  ])
    assert.ok(body.includes(text), text);
  assert.ok(body.includes('Nächster Bericht: 03.01., 07:00'));
  assert.ok(!body.includes('Gestern'));
  assert.ok(!body.includes(evil) && body.includes('&lt;script&gt;'));
  assert.match(headers.get('content-security-policy')!, /^default-src 'none'; style-src 'self';/);
  assert.equal((await get('/style.css')).headers.get('content-type'), 'text/css; charset=utf-8');
});

test('what is new and what to do is shown', async (context) => {
  const get = await open(context, {
    reports: [
      report({
        status: 'attention',
        alerts: [{ title: 'Freigabe', fields: [['Port', '22']], count: 1, isNew: true }],
        problems: ['Etwas fehlt'],
        rating: {
          status: 'attention',
          headline: 'x',
          summary: 'x',
          findings: [
            { severity: 'warning', title: 'SSH offen', detail: 'd', action: 'Prüfe Port 22' },
          ],
        },
      }),
    ],
  });
  const { body } = await get('/');
  for (const text of [
    'Bitte ansehen',
    'Neu: Freigabe',
    'SSH offen',
    'Prüfe Port 22',
    'Etwas fehlt',
  ])
    assert.ok(body.includes(text), text);
});

test('older reports can be looked up, other files cannot', async (context) => {
  const get = await open(context, { reports: [report()] });
  assert.match((await get('/reports')).body, /href="\/reports\/2026-01-02_0700"/);
  assert.equal((await get('/reports/2026-01-02_0700')).status, 200);
  for (const path of ['/reports/2026-01-03_0700', '/reports/..%2fstate', '/nope', '//x', '/%'])
    assert.equal((await get(path)).status, 404, path);
  assert.equal((await get('/', { method: 'POST' })).status, 405);
});

test('without a report the page says when the next one comes', async (context) => {
  const get = await open(context);
  assert.match((await get('/')).body, /Es gibt noch keinen Bericht\. Nächster Bericht: 03\.01\./);
});

test('logs are shown with their fields, and the search cannot leave its quotes', async (context) => {
  const asked: unknown[] = [];
  const get = await open(context, {
    lines: async (...question) => {
      asked.push(question);
      return [{ time: created, labels: { src: '203.0.113.7' }, text: `SRC=203.0.113.7 ${evil}` }];
    },
  });
  const search = new URLSearchParams({ query: 'blocked', hours: '6', text: 'a`} | b "c' });
  const { body } = await get(`/logs?${search}`);
  assert.match(body, /<th[^>]*>\s*Quelle\s*<\/th>/);
  assert.match(body, /<td[^>]*whitespace-nowrap[^>]*>203\.0\.113\.7<\/td>/);
  assert.ok(!body.includes(evil));
  assert.deepEqual(asked, [
    [
      '{job="fw"} | regexp `SRC=(?P<src>\\S+)` |= "a`} | b \\"c"',
      created + 3_600 - 6 * 3_600,
      created + 3_600,
      200,
    ],
  ]);
});

test('a Loki that does not answer is shown on the page', async (context) => {
  const get = await open(context, { lines: () => Promise.reject(new Error('Loki is away')) });
  const { status, body } = await get('/logs?query=other&hours=99999');
  assert.equal(status, 200);
  assert.match(body, /Loki is away/);
});

test('with a password nothing is shown without it', async (context) => {
  const get = await open(context, { password: 'pass:wörd', reports: [report()] });
  const login = (text: string) => ({
    headers: { authorization: `Basic ${Buffer.from(text).toString('base64')}` },
  });
  for (const init of [undefined, login('marc:wrong'), login('')]) {
    const { status, body } = await get('/', init);
    assert.equal(status, 401);
    assert.ok(!body.includes('ruhig'));
  }
  assert.equal((await get('/', login('anyone:pass:wörd'))).status, 200);
});

const post = (token: string): RequestInit => ({
  method: 'POST',
  body: new URLSearchParams({ token }),
  redirect: 'manual',
});
const tokenOf = (body: string) => /name="token" value="([\w-]+)"/.exec(body)?.[1] ?? '';

test('the button starts a report, and the page reloads until it is ready', async (context) => {
  const runs = new Runs();
  const get = await open(context, { reports: [report()], runs });
  const { body } = await get('/');
  assert.match(body, /Jetzt Bericht erstellen/);
  assert.doesNotMatch(body, /http-equiv="refresh"/);

  const { status, headers } = await get('/run', post(tokenOf(body)));
  assert.deepEqual([status, headers.get('location')], [303, '/']);
  assert.ok(runs.requested);
  const waiting = (await get('/')).body;
  assert.match(waiting, /Ein Bericht wird erstellt/);
  assert.match(waiting, /http-equiv="refresh"/);
  assert.doesNotMatch(waiting, /Jetzt Bericht erstellen/);
});

test('the first report can be started as well', async (context) => {
  const get = await open(context, { runs: new Runs() });
  assert.match((await get('/')).body, /Es gibt noch keinen Bericht[^]*Jetzt Bericht erstellen/);
});

test('other web pages cannot start a report', async (context) => {
  const runs = new Runs();
  const get = await open(context, { runs });
  for (const token of ['', 'guessed', 'x'.repeat(5_000)])
    assert.equal((await get('/run', post(token))).status, 403);
  assert.equal((await get('/run')).status, 404);
  assert.ok(!runs.busy);
});

test('without the password no report can be started', async (context) => {
  const runs = new Runs();
  const get = await open(context, { password: 'secret', runs });
  const headers = { authorization: `Basic ${Buffer.from(':secret').toString('base64')}` };
  const token = tokenOf((await get('/', { headers })).body);
  assert.notEqual(token, '');
  assert.equal((await get('/run', post(token))).status, 401);
  assert.ok(!runs.busy);
  assert.equal((await get('/run', { ...post(token), headers })).status, 303);
  assert.ok(runs.busy);
});

test('the start page puts missing logs above a report that was fine', async (context) => {
  const get = await open(context, { reports: [report()], outage: created + 1_800 });
  const { body } = await get('/');
  const warning = body.indexOf('Seit etwa 02.01., 07:30 kommen keine Logs mehr an.');
  assert.ok(warning > 0 && warning < body.indexOf('Alles ruhig'));
  const fine = await open(context, { reports: [report()] });
  assert.ok(!(await fine('/')).body.includes('kommen keine Logs'));
});

test('the start page puts alerts since the last report above it', async (context) => {
  const alert = (port: string, time: number) => ({
    time,
    title: 'Freigabe',
    fields: [['Port', port]] as [string, string][],
    count: 1,
    isNew: true,
  });
  const alerts = [
    alert('8022', created - 60),
    alert('9022', created + 1_800),
    alert(evil, created + 1_800),
  ];
  const get = await open(context, { reports: [report()], alerts });
  const { body } = await get('/');
  const shown = body.indexOf('Neu seit dem letzten Bericht: Freigabe');
  assert.ok(shown > 0 && shown < body.indexOf('Alles ruhig'));
  assert.ok(body.includes('9022') && !body.includes('8022') && !body.includes(evil));
});
