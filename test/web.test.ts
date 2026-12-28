import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import type { AlertState } from '../src/alerts.ts';
import type { LokiGroups, LokiLines, LokiSeries } from '../src/loki.ts';
import type { Report } from '../src/report.ts';
import { Runs } from '../src/serve.ts';
import { saveAlerts, saveOutage, saveReport } from '../src/storage.ts';
import { Settings } from '../src/settings.ts';
import { createHandler } from '../src/web.ts';
import { Questions } from '../src/questions.ts';
import {
  answered,
  fakeClaude,
  noSeries,
  placeBlocklist,
  placeLists,
  temporary,
} from './helpers.ts';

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
    series?: LokiSeries['series'];
    groups?: LokiGroups['groups'];
    outage?: number;
    runs?: Runs;
    questions?: Questions;
    claudeCommand?: string;
    limit?: number;
    alerts?: AlertState['alerts'];
    lists?: boolean;
    blocklist?: string[];
    /** Own addresses and when they were last seen. */
    own?: Record<string, number>;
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
claude: { language: de, questions_per_day: ${options.limit ?? 20} }
storage: { directory: ${directory} }
web: {}
`,
  );
  if (options.lists) placeLists(directory);
  if (options.blocklist) placeBlocklist(directory, ...options.blocklist);
  if (options.own)
    writeFileSync(
      join(directory, 'own-addresses.json'),
      JSON.stringify({ version: 1, addresses: options.own }),
    );
  const env = { ANTHROPIC_API_KEY: 'k', WEB_PASSWORD: options.password };
  const settings = new Settings(path, env);
  for (const one of options.reports ?? []) saveReport(directory, one);
  if (options.alerts) saveAlerts(directory, { version: 1, sent: {}, alerts: options.alerts });
  if (options.outage) saveOutage(directory, { since: options.outage });
  const handler = createHandler({
    settings,
    loki: {
      query: async () => [],
      lines: options.lines ?? (async () => []),
      series: options.series ?? noSeries.series,
      groups: options.groups ?? noSeries.groups,
    },
    ...(options.runs && { runs: options.runs }),
    ...(options.questions && { questions: options.questions }),
    ...(options.claudeCommand && { claudeCommand: options.claudeCommand }),
    now: () => created + 3_600,
  });
  const server = createServer(handler).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => server.close());
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return async (path: string, init?: RequestInit) => {
    const response = await fetch(address + path, init);
    return {
      status: response.status,
      headers: response.headers,
      url: response.url,
      body: await response.text(),
    };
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
        alerts: [
          {
            title: 'Freigabe',
            fields: [['Port', '22']],
            count: 1,
            isNew: true,
            steps: { guide: 'ipfire-forward', target: `Port ${evil}` },
          },
        ],
        problems: ['Etwas fehlt'],
        rating: {
          status: 'attention',
          headline: 'x',
          summary: 'x',
          findings: [
            {
              severity: 'warning',
              title: 'SSH offen',
              detail: 'd',
              action: 'Prüfe Port 22',
              steps: 'ipfire-ips',
            },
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
    'suche die Regel zu Port &lt;script&gt;',
    'Protokolldateien → IPS-Protokolldateien und suche die Meldung.',
  ])
    assert.ok(body.includes(text), text);
  assert.ok(!body.includes(evil));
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
  assert.match(body, /<td[^>]*whitespace-nowrap[^>]*><a[^>]*>203\.0\.113\.7<\/a\s*><\/td>/);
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

test('passwords cannot be tried without end', async (context) => {
  const get = await open(context, { password: 'pass:wörd', reports: [report()] });
  const enter = (password: string) =>
    get('/', {
      headers: { authorization: `Basic ${Buffer.from(`:${password}`).toString('base64')}` },
    });
  assert.equal((await get('/')).status, 401, 'none does not count');
  for (let i = 0; i < 10; i++) assert.equal((await enter(`wrong ${i}`)).status, 401);
  for (const password of ['wrong 10', 'pass:wörd']) {
    const { status, headers, body } = await enter(password);
    assert.equal(status, 429);
    assert.equal(headers.get('retry-after'), '10');
    assert.match(body, /in 10 Sekunden/);
  }
});

test('without a password, no page from elsewhere can read along', async (context) => {
  const ask = async (password: string | undefined, host: string) => {
    const get = await open(context, { ...(password && { password }), reports: [report()] });
    const { port } = new URL((await get('/')).url);
    return new Promise<number | undefined>((resolve, reject) =>
      request({ host: '127.0.0.1', port, headers: { host } }, (response) => {
        response.resume();
        resolve(response.statusCode);
      })
        .on('error', reject)
        .end(),
    );
  };
  assert.equal(await ask(undefined, 'evil.example'), 421);
  assert.equal(await ask(undefined, 'core.lan:8080'), 200);
  assert.equal(await ask('secret', 'logs.example.org'), 401);
});

test('the icons are there without the password, and the page names them', async (context) => {
  const get = await open(context, { password: 'open sesame' });
  const authorization = `Basic ${Buffer.from(':open sesame').toString('base64')}`;
  const { body } = await get('/', { headers: { authorization } });
  for (const [path, type] of [
    ['/icon.svg', 'image/svg+xml'],
    ['/apple-touch-icon.png', 'image/png'],
  ] as const) {
    assert.ok(body.includes(`href="${path}"`));
    const icon = await get(path);
    assert.equal(icon.status, 200);
    assert.equal(icon.headers.get('content-type'), type);
  }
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
    { ...alert('22', created + 1_800), isNew: false, within: 600 },
  ];
  const get = await open(context, { reports: [report()], alerts });
  const { body } = await get('/');
  const shown = body.indexOf('Neu seit dem letzten Bericht: Freigabe');
  assert.ok(shown > 0 && shown < body.indexOf('Alles ruhig'));
  assert.ok(body.includes('Viele innerhalb von 10 Minuten: Freigabe'));
  assert.ok(body.includes('9022') && !body.includes('8022') && !body.includes(evil));
});

const hourly = (counts: Record<number, number>) => ({
  step: 3_600,
  counts: Array.from({ length: 24 }, (_, hour) => counts[hour] ?? 0),
});

/** The rows of the table below the graph with this title. */
function graphRows(body: string, title: string): string[] | undefined {
  const table = new RegExp(`sr-only">: ${title}</span>[^]*?<tbody[^>]*>([^]*?)</tbody>`).exec(body);
  return table?.[1]!
    .split('</tr>')
    .map((row) =>
      row
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);
}

test('a report shows its lines over the period, and the numbers as a table', async (context) => {
  const one = report();
  one.sections[0]!.timeline = hourly({ 0: 34, 20: 1_200 });
  const get = await open(context, { reports: [one] });
  const { body } = await get('/');
  const rows = graphRows(body, 'Zeilen je Stunde')!;
  assert.equal(rows.length, 24);
  assert.equal(rows[0], '01.01., 07:00 – 01.01., 08:00 34');
  assert.equal(rows[20], '02.01., 03:00 – 02.01., 04:00 1.200');
  // Only sections with lines have a column.
  assert.equal(body.match(/class="fill-chart"\s+x=/g)?.length, 2);
  assert.doesNotMatch(body, /<script|style="|Im Vergleich mit/);
});

test('a report from before there were graphs is complete without them', async (context) => {
  const get = await open(context, { reports: [report()] });
  const { status, body } = await get('/');
  assert.equal(status, 200);
  assert.doesNotMatch(body, /<details/);
  assert.match(body, /1\.234/);
});

test('a report is compared with the first similar one of each day before', async (context) => {
  const day = 86_400;
  const at = (time: number, total: number, seconds = day) => {
    const one = report({ created: time });
    Object.assign(one.sections[0]!, { total, window: { start: time - seconds, end: time } });
    return one;
  };
  const get = await open(context, {
    reports: [
      at(created - 40 * day, 1),
      at(created - 3 * day, 20, 3 * day),
      at(created - 2 * day, 30),
      at(created - 2 * day + 3_600, 31),
      at(created - day, 40),
      at(created - 3_600, 41),
      at(created, 50),
    ],
  });
  const title = 'Im Vergleich mit früheren Berichten';
  assert.deepEqual(graphRows((await get('/')).body, title), [
    '31.12., 07:00 30',
    '01.01., 07:00 40',
    '02.01., 07:00 50',
  ]);
  // Seen from an older report, later ones do not count, and two days are too few.
  assert.equal(graphRows((await get('/reports/2026-01-01_0700')).body, title), undefined);
});

test('the logs have a graph of all matching lines', async (context) => {
  const asked: string[] = [];
  const lines = async () => [{ time: created, labels: {}, text: 'x' }];
  const get = await open(context, {
    lines,
    series: async (logql, start, end, step) => {
      asked.push(logql);
      return [
        [start, 5_000],
        [end, step],
      ];
    },
  });
  const { body } = await get('/logs?query=blocked&hours=6&text=abc');
  assert.equal(
    asked[0],
    'sum(count_over_time({job="fw"} | regexp `SRC=(?P<src>\\S+)` |= `abc` [900s]))',
  );
  assert.match(body, /5\.900 Zeilen/);
  assert.equal(graphRows(body, 'Zeilen je 15 Minuten')!.length, 24);

  const failing = await open(context, { lines, series: () => Promise.reject(new Error('slow')) });
  const without = await failing('/logs');
  assert.match(without.body, /1 Zeilen/);
  assert.doesNotMatch(without.body, /slow|<details/);
});

test('country and provider are next to public addresses, also in older reports', async (context) => {
  const older = report();
  older.sections[0]!.counts[0]!.entries = [
    { fields: [['Quelle', '203.0.113.7']], count: 3, isNew: false },
    { fields: [['Quelle', '192.168.1.5']], count: 2, isNew: false },
  ];
  const get = await open(context, {
    lists: true,
    reports: [older],
    lines: async () => [{ time: created, labels: { src: '203.0.113.7' }, text: 'x' }],
  });
  for (const path of ['/', '/logs']) {
    const { body } = await get(path);
    assert.ok(body.includes('Niederlande, Example &lt;b&gt;Hosting&lt;/b&gt; B.V.'), path);
    assert.ok(!body.includes('Vereinigte Staaten'));
  }
});

test('only the map has scripts, and only those of LogBrief', async (context) => {
  const get = await open(context, {
    reports: [report()],
    lists: true,
    own: { '203.0.113.20': created },
    groups: async () => [
      { labels: { src: '203.0.113.7' }, points: [[created + 3_600, 4]] },
      { labels: { src: '203.0.113.20' }, points: [[created + 3_600, 2]] },
    ],
  });
  const map = await get('/map');
  assert.equal(map.status, 200);
  const policy = map.headers.get('content-security-policy')!;
  assert.match(policy, /script-src 'self'; connect-src 'self'; require-trusted-types-for 'script'/);
  assert.match(policy, /default-src 'none'/);
  assert.doesNotMatch(policy, /unsafe/);
  // Nothing within the page would run, neither scripts nor styles.
  assert.doesNotMatch(map.body, /<script(?! src="\/map\/)|<style| style=| on\w+=/);
  for (const [, address] of map.body.matchAll(/<script src="([^"]+)"/g)) {
    const { status, headers } = await get(address!);
    assert.equal(status, 200);
    assert.equal(headers.get('content-type'), 'text/javascript; charset=utf-8');
  }
  for (const path of ['/', '/reports', '/logs', '/settings', '/map.json', '/map/nothing.js'])
    assert.doesNotMatch((await get(path)).headers.get('content-security-policy')!, /script-src/);

  const { headers, body } = await get('/map.json');
  assert.equal(headers.get('content-type'), 'application/json; charset=utf-8');
  const data = JSON.parse(body);
  assert.equal(data.home, 'DE');
  assert.deepEqual(data.countries, { NL: 'Niederlande' });
  assert.equal(data.times.length, 25);
  assert.equal(data.connections[0].from, '203.0.113.7');
  assert.equal(data.connections[0].kind, 'blocked');
  assert.equal(data.connections[1].country, 'LAN');
  assert.equal(data.connections[1].provider, 'eigene Adresse');
  assert.equal((await get('/map/nothing.js')).status, 404);
});

test('the map needs the password as well', async (context) => {
  const get = await open(context, { password: 'open sesame' });
  for (const path of ['/map', '/map.json', '/map/page.js'])
    assert.equal((await get(path)).status, 401);
});

const visits = (...hosts: string[]) => {
  const one = report();
  one.sections[0]!.counts = [
    {
      title: 'Dienst',
      entries: hosts.map((host) => ({ fields: [['Dienst', host]], count: 1, isNew: false })),
      different: hosts.length,
      otherNew: 0,
    },
  ];
  return one;
};

test('services have their name and logo, and the logo comes from here', async (context) => {
  const get = await open(context, {
    reports: [visits('nextcloud.example.org', 'shop.example.org')],
  });
  const { body } = await get('/');
  assert.match(body, /src="\/logos\/nextcloud\.svg"[^]*nextcloud\.example\.org[^]*>Nextcloud</);
  assert.equal(body.match(/<img/g)?.length, 1);
  const logo = await get('/logos/nextcloud.svg');
  assert.equal(logo.status, 200);
  assert.match(logo.headers.get('content-type')!, /^image\/svg\+xml/);
  for (const path of ['/logos/nothing.svg', '/logos/..%2Fweb.svg'])
    assert.equal((await get(path)).status, 404);
});

test('a report without services has no pictures', async (context) => {
  const get = await open(context, { reports: [visits('shop.example.org')] });
  assert.doesNotMatch((await get('/')).body, /<img|rounded-lg border bg-muted font-semibold/);
});

test('known attackers are marked, and what got through is named', async (context) => {
  const entry = { fields: [['Quelle', '203.0.113.7']] as [string, string][], count: 3 };
  const one = report();
  one.sections[0]!.counts[0]!.entries = [{ ...entry, isNew: false }];
  one.gotThrough = [{ title: 'Zugriffe', ...entry, isNew: false }];
  const get = await open(context, {
    blocklist: ['203.0.113.7'],
    reports: [one],
    lines: async () => [{ time: created, labels: { src: '203.0.113.7' }, text: 'x' }],
  });
  const { body } = await get('/');
  assert.equal(body.match(/auf Angreiferliste/g)?.length, 1, 'the heading is enough');
  assert.match(body, /Durchgekommen trotz Angreiferliste: Zugriffe/);
  assert.equal((await get('/logs')).body.match(/auf Angreiferliste/g)?.length, 1);
});

test('the own address is marked, as far as it was the own one at the time', async (context) => {
  const one = report();
  one.sections[0]!.counts[0]!.entries = ['203.0.113.7', '203.0.113.20'].map((address) => ({
    fields: [['Quelle', address]],
    count: 3,
    isNew: false,
  }));
  const get = await open(context, {
    lists: true,
    own: { '203.0.113.7': created - 3_600, '203.0.113.20': created - 30 * 86_400 },
    reports: [one],
    lines: async () => [{ time: created, labels: { src: '203.0.113.7' }, text: 'x' }],
  });
  for (const path of ['/', '/logs']) {
    const { body } = await get(path);
    assert.equal(body.match(/eigene Adresse/g)?.length, 1, path);
    assert.ok(!body.includes('Niederlande'), path);
  }
});

test('a weekly report has its own page, and the start page keeps the daily one', async (context) => {
  const day = 86_400;
  const days = Array.from({ length: 14 }, (_, i) => ({
    start: created - (14 - i) * day,
    end: created - (13 - i) * day,
    count: i === 2 ? undefined : i < 7 ? 100 : 160,
  }));
  const development = { perDay: 160, before: 100, trend: 'more' as const };
  const [section] = report().sections;
  const weekly = report({
    kind: 'week',
    headline: 'Es wird mehr',
    note: 'Ein Hinweis',
    sections: [
      {
        ...section!,
        total: 1_120,
        previousTotal: undefined,
        week: { ...development, days },
        counts: [
          {
            title: 'Quelle',
            entries: [
              { fields: [['Quelle', evil]], count: 1_120, isNew: false, week: development },
            ],
            different: 1,
            otherNew: 0,
          },
        ],
      },
    ],
  });
  const get = await open(context, { reports: [weekly, report()] });
  const start = (await get('/')).body;
  assert.ok(start.includes('Alles ruhig') && start.includes('1.234'));
  assert.ok(start.includes('href="/reports/2026-01-02_0700_week"'));
  assert.ok((await get('/reports')).body.includes('Wochenbericht vom 02.01., 07:00'));
  const { status, body } = await get('/reports/2026-01-02_0700_week');
  assert.equal(status, 200);
  for (const text of [
    'Es wird mehr',
    'Ein Hinweis',
    '160 je Tag, Woche davor: 100',
    `+60${nbsp}%`,
    'Mehr geworden: Quelle',
    '(keine Logs)',
  ])
    assert.ok(body.includes(text), text);
  assert.ok(!body.includes(evil));
});

test('a question about a weekly report stays with it', async (context) => {
  const questions = new Questions();
  const claude = fakeClaude(answered({ paragraphs: ['Es wurde mehr.'] }));
  const weekly = report({ kind: 'week' });
  const options = { reports: [weekly, report()], questions, claudeCommand: claude.command };
  const get = await open(context, options);
  const path = '/reports/2026-01-02_0700_week';
  const { body } = await get(path);
  assert.match(body, /name="report" value="2026-01-02_0700_week"/);
  const { headers } = await get('/ask', asking(tokenOf(body), { report: '2026-01-02_0700_week' }));
  assert.equal(headers.get('location'), `${path}#questions`);
  await finished(questions);
  assert.match((await get(path)).body, /Es wurde mehr\./);
  assert.doesNotMatch((await get('/reports/2026-01-02_0700')).body, /Es wurde mehr\./);
});

const asking = (token: string, more: Record<string, string> = {}): RequestInit => ({
  ...post(token),
  body: new URLSearchParams({ token, report: '2026-01-02_0700', question: 'Was war?', ...more }),
});

const finished = async (questions: Questions) => {
  while (questions.open) await new Promise((resolve) => setTimeout(resolve, 20));
};

test('a question is answered below the report, and the page reloads until then', async (context) => {
  const questions = new Questions();
  const claude = fakeClaude(answered({ paragraphs: ['Um drei war viel los.', evil] }));
  const get = await open(context, {
    reports: [report()],
    questions,
    claudeCommand: claude.command,
  });
  const { body } = await get('/');
  assert.match(body, /Claude fragen/);
  assert.doesNotMatch(body, /http-equiv="refresh"/);

  const { status, headers } = await get(
    '/ask',
    asking(tokenOf(body), { question: `Was? ${evil}` }),
  );
  assert.deepEqual([status, headers.get('location')], [303, '/reports/2026-01-02_0700#questions']);
  for (const path of ['/', '/reports/2026-01-02_0700']) {
    const waiting = (await get(path)).body;
    assert.match(waiting, /http-equiv="refresh"/);
    assert.match(waiting, /Claude antwortet gerade/);
    assert.doesNotMatch(waiting, /action="\/ask"/);
  }
  await finished(questions);
  const done = (await get('/reports/2026-01-02_0700')).body;
  assert.match(done, /Um drei war viel los\./);
  assert.match(done, /action="\/ask"/);
  assert.doesNotMatch(done, /http-equiv="refresh"/);
  assert.ok(!done.includes(evil));
});

test('questions need the token, a report and the password', async (context) => {
  const questions = new Questions();
  const claude = fakeClaude(answered({ paragraphs: ['x'] }));
  const get = await open(context, {
    reports: [report()],
    questions,
    claudeCommand: claude.command,
    password: 'secret',
  });
  const headers = { authorization: `Basic ${Buffer.from(':secret').toString('base64')}` };
  const token = tokenOf((await get('/', { headers })).body);
  assert.equal((await get('/ask', asking(token))).status, 401);
  assert.equal((await get('/ask', { ...asking('guessed'), headers })).status, 403);
  const wrong: Record<string, string>[] = [
    { report: '../../etc/passwd' },
    { report: '' },
    { question: ' ' },
  ];
  for (const more of wrong) await get('/ask', { ...asking(token, more), headers });
  assert.equal(questions.open, undefined);
  assert.equal(claude.calls().length, 0);
});

test('there are only so many questions a day, and none without permission', async (context) => {
  const questions = new Questions();
  const claude = fakeClaude(answered({ paragraphs: ['x'] }));
  const options = { reports: [report()], questions, claudeCommand: claude.command };
  const get = await open(context, { ...options, limit: 1 });
  const token = tokenOf((await get('/')).body);
  await get('/ask', asking(token));
  await finished(questions);
  assert.match((await get('/')).body, /Die Grenze von 1 Fragen/);
  await get('/ask', asking(token));
  await finished(questions);
  assert.equal(claude.calls().length, 1);

  const off = await open(context, { ...options, limit: 0 });
  assert.doesNotMatch((await off('/')).body, /Claude fragen/);
});

test('an address leads to a page with everything about it', async (context) => {
  const asked: string[] = [];
  const get = await open(context, {
    lists: true,
    reports: [visits('203.0.113.7', '2001:db8::7', 'shop.example.org')],
    series: async (logql, start) => {
      asked.push(logql);
      return logql.includes('203.0.113.7') ? [[start, 12]] : [];
    },
    lines: async (_, start, end, __, direction) => [
      { time: direction === 'forward' ? start + 60 : end - 60, labels: {}, text: evil },
    ],
  });
  const links = [...(await get('/')).body.matchAll(/href="(\/addresses\/[^"]+)"/g)];
  assert.deepEqual(
    links.map(([, href]) => href),
    ['/addresses/203.0.113.7', '/addresses/2001:db8::7'],
  );

  const { status, body, headers } = await get('/addresses/203.0.113.7?days=1');
  assert.equal(status, 200);
  assert.doesNotMatch(headers.get('content-security-policy')!, /script-src/);
  for (const text of [
    'Niederlande, Example &lt;b&gt;Hosting&lt;/b&gt; B.V.',
    '01.01., 08:01',
    '02.01., 07:59',
    'href="/logs?query=blocked&amp;hours=24&amp;text=203.0.113.7"',
  ])
    assert.ok(body.includes(text), text);
  assert.equal(graphRows(body, 'Zeilen je Stunde')![0], '01.01., 08:00 – 01.01., 09:00 12');

  // Own devices have a page as well, also if there is nothing about them.
  const device = await get('/addresses/192.168.1.5');
  assert.match(device.body, /Heimnetz[^]*Keine Abfrage hat in diesem Zeitraum/);

  asked.length = 0;
  for (const wrong of ['999.1.1.1', '1.2.3.4"', 'shop.example.org', 'fe80::1%25eth0', ''])
    assert.equal((await get(`/addresses/${wrong}`)).status, 404, wrong);
  assert.deepEqual(asked, []);
});

test('the page of an address names what failed, and needs the password', async (context) => {
  const series = () => Promise.reject(new Error('Loki is away'));
  const failing = await open(context, { series });
  const { status, body } = await failing('/addresses/203.0.113.7');
  assert.equal(status, 200);
  assert.match(body, /„Geblockt“ konnte nicht abgefragt werden: Loki is away/);
  assert.doesNotMatch(body, /Keine Abfrage hat/);
  const closed = await open(context, { password: 'secret' });
  assert.equal((await closed('/addresses/203.0.113.7')).status, 401);
});

test('only with a password, reports and logs offer to mark values as known', async (context) => {
  const one = report();
  one.sections[0]!.counts[0]!.entries = [
    { fields: [['Quelle', '203.0.113.7']], count: 3, isNew: true },
    { fields: [['Quelle', '0.0.0.0/0']], count: 2, isNew: false },
    { fields: [['Anderes', 'x']], count: 1, isNew: false },
  ];
  const lines = async () => [{ time: created, labels: { src: '203.0.113.7' }, text: 'x' }];
  const headers = { authorization: `Basic ${Buffer.from(':secret').toString('base64')}` };
  const get = await open(context, { password: 'secret', reports: [one], lines });
  for (const path of ['/', '/logs?query=blocked&hours=6&text=a+b'])
    assert.equal((await get(path, { headers })).body.match(/href="\/known\?/g)?.length, 1, path);
  const logs = (await get('/logs?query=blocked&hours=6&text=a+b', { headers })).body;
  const link = /href="(\/known\?[^"]*)"/.exec(logs)![1]!.replaceAll('&amp;', '&');
  const { body } = await get(link, { headers });
  assert.match(body, /name="from" value="\/logs\?query=blocked&amp;hours=6&amp;text=a\+b"/);

  const without = await open(context, { reports: [one], lines });
  for (const path of ['/', '/logs']) assert.doesNotMatch((await without(path)).body, /\/known/);
  assert.equal((await without('/known?query=blocked&match.src=x')).status, 404);
  assert.equal((await without('/known', { method: 'POST' })).status, 405);
});

test('a wrong rating can be marked, changed and removed, with a password only', async (context) => {
  const findings = [
    { severity: 'warning' as const, title: `Scan ${evil}`, detail: 'd', action: 'a' },
  ];
  const rating = { status: 'attention' as const, headline: 'Viele Scans', summary: 's', findings };
  const reports = [report({ rating })];
  const headers = { authorization: `Basic ${Buffer.from(':secret').toString('base64')}` };
  const get = await open(context, { password: 'secret', reports });
  const see = async (path: string) => (await get(path, { headers })).body;
  const path = '/reports/2026-01-02_0700';
  assert.equal((await see(path)).match(/href="\/correct\?/g)?.length, 2);
  assert.match(await see('/reports'), /0 von 1/);

  const form = await see('/correct?report=2026-01-02_0700&part=0');
  assert.ok(form.includes('Scan &lt;script&gt;'));
  assert.doesNotMatch(form, /value="remove"/);
  const token = /name="token" value="([^"]+)"/.exec(form)![1]!;
  const post = (more: Record<string, string>) =>
    get('/correct', {
      method: 'POST',
      headers,
      redirect: 'manual',
      body: new URLSearchParams({ token, report: '2026-01-02_0700', part: '0', ...more }),
    });

  assert.equal((await post({ verdict: 'strict', token: 'x' })).status, 403);
  const missing = await post({ note: 'Mein NAS', verdict: 'nope' });
  assert.equal(missing.status, 422);
  assert.match(missing.body, /Wähle aus, was nicht stimmt\.[^]*value="Mein NAS"/);
  assert.equal((await post({ part: '7', verdict: 'strict' })).status, 422);
  assert.match(await see('/reports'), /0 von 1/);

  const saved = await post({ verdict: 'strict', note: `Mein NAS ${evil}` });
  assert.deepEqual([saved.status, saved.headers.get('location')], [303, `${path}#finding-0`]);
  await post({ verdict: 'wrong', note: 'Mein NAS' });
  assert.match(await see(path), /inhaltlich falsch[^]*Mein NAS[^]*Ändern/);
  const list = await see('/corrections');
  assert.match(list, /1 von 1[^]*100 %[^]*1× inhaltlich falsch/);
  assert.ok(!list.includes(evil));

  await post({ action: 'remove' });
  assert.match(await see('/corrections'), /0 von 1[^]*noch nichts markiert/);

  const without = await open(context, { reports });
  assert.doesNotMatch((await without(path)).body, /\/correct\?/);
  assert.equal((await without('/correct?report=2026-01-02_0700&part=0')).status, 404);
  assert.equal((await without('/correct', { method: 'POST' })).status, 405);
  assert.equal((await get('/corrections')).status, 401);
});
