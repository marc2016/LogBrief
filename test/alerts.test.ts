import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkAlerts, createAlertWatch, type Sent } from '../src/alerts.ts';
import { emptyState, remember, saveState, type State } from '../src/compare.ts';
import { parseConfig, type Secrets } from '../src/config.ts';
import { LokiError } from '../src/loki.ts';
import { loadAlerts, statePath } from '../src/storage.ts';
import { runQuery } from '../src/summary.ts';
import { temporary, type FakeLoki, noSeries, placeLists } from './helpers.ts';

const morning = Date.UTC(2026, 0, 2, 7) / 1_000;
const minute = 60;
const hour = 60 * minute;
const day = 24 * hour;

const configWith = (more = '') =>
  parseConfig(`
own: { detect: false }
source: { url: 'http://loki:3100' }
queries:
  - { name: forwards, logql: '{job="fw"} |= "FORWARDFW"', labels: [dpt, src], count: [{ by: [src] }, { by: [dpt], new: alert }] }
  - { name: blocked, logql: '{job="fw"} |= "DROP"', labels: [src], count: [{ by: [src] }] }
${more}`);

/** A Loki with these port forwardings, each at one moment, that looks at the period. */
function lokiWith(forwards: [port: string, time: number][]) {
  const asked: string[] = [];
  const loki: FakeLoki = {
    ...noSeries,
    query: async (logql, end) => {
      asked.push(logql);
      const start = end - Number(/\[(\d+)s\]/.exec(logql)![1]);
      const ports = forwards.filter(([, time]) => time > start && time <= end);
      if (!logql.startsWith('topk')) return [{ labels: {}, value: ports.length }];
      return [...new Set(ports.map(([port]) => port))].map((port) => ({
        labels: { dpt: port },
        value: ports.filter(([one]) => one === port).length,
      }));
    },
  };
  return { loki, asked };
}

/** The state after a daily run that saw these ports. */
const seen = (ports: string[], end = morning, state = emptyState(), rememberDays = 0): State =>
  remember(
    state,
    [
      {
        name: 'forwards',
        window: { start: end - day, end },
        total: ports.length,
        known: 0,
        counts: [
          {
            by: ['dpt'],
            entries: ports.map((port) => ({ values: [port], count: 1 })),
            without: 0,
            truncated: false,
          },
        ],
      },
    ],
    rememberDays,
  );

const portsOf = (check: Awaited<ReturnType<typeof checkAlerts>>) =>
  check.report?.alerts.map(({ fields }) => fields[0]![1]);

const quiet = { config: configWith(), log: () => {} };

test('a new opening is reported once until the next daily run', async () => {
  const { loki, asked } = lokiWith([
    ['443', morning + hour],
    ['22', morning + hour],
    ['22', morning + 5 * hour],
  ]);
  const state = seen(['443']);
  const first = await checkAlerts({ ...quiet, loki, state, sent: {}, now: morning + hour + 60 });
  assert.deepEqual(portsOf(first), ['22']);
  assert.equal(first.report!.status, 'attention');
  assert.equal(first.report!.headline, 'Something new has turned up');
  assert.deepEqual(first.report!.sections, []);
  assert.ok(
    asked.every((logql) => logql.includes('FORWARDFW')),
    'only counts set to alert',
  );
  assert.ok(!asked.some((logql) => logql.includes('by (src)')));

  const again = { ...quiet, loki, state, sent: first.sent, now: morning + 5 * hour + 60 };
  assert.equal((await checkAlerts(again)).report, undefined);
});

test('several new values come in one message, known ones and old ones do not', async () => {
  const { loki, asked } = lokiWith([
    ['22', morning + 60],
    ['23', morning + 60],
  ]);
  const config = configWith('known: [{ label: x, match: { dpt: 8080 } }]');
  const check = await checkAlerts({
    ...quiet,
    config,
    loki,
    state: seen([]),
    sent: {},
    now: morning + 120,
  });
  assert.deepEqual(portsOf(check), ['22', '23']);
  assert.ok(asked.some((logql) => logql.includes('dpt != "8080"')));
});

test('without a daily run there is nothing to compare with', async () => {
  const { loki, asked } = lokiWith([['22', morning]]);
  const check = await checkAlerts({ ...quiet, loki, state: emptyState(), sent: {}, now: morning });
  assert.deepEqual(check, { report: undefined, sent: {} });
  assert.deepEqual(asked, []);
});

test('a check covers the time of the ones that failed, and lines that came late', async () => {
  const state = seen([]);
  const { loki } = lokiWith([
    ['22', morning + 20 * minute],
    ['23', morning + 8 * minute],
  ]);
  const { sent } = await checkAlerts({
    ...quiet,
    loki: lokiWith([]).loki,
    state,
    sent: {},
    now: morning + 10 * minute,
  });
  const logged: string[] = [];
  const failed = await checkAlerts({
    ...quiet,
    loki: { query: () => Promise.reject(new LokiError('too much')) },
    log: (message) => logged.push(message),
    state,
    sent,
    now: morning + 25 * minute,
  });
  assert.equal(failed.report, undefined);
  assert.deepEqual(failed.sent, sent);
  assert.deepEqual(logged, ['Alerts of forwards: too much']);
  const next = await checkAlerts({
    ...quiet,
    loki,
    state,
    sent: failed.sent,
    now: morning + 40 * minute,
  });
  assert.deepEqual(portsOf(next), ['22', '23']);
});

test('what was sent is forgotten like what a daily run has seen', async () => {
  for (const [rememberDays, expected] of [
    [0, ['22']],
    [7, undefined],
  ] as const) {
    const config = configWith(`compare: { remember_days: ${rememberDays} }`);
    const sent: Sent = {
      forwards: { end: morning, values: { dpt: { '["22"]': morning + hour } } },
    };
    // The daily run a day later did not have it, for example because there were too many values.
    const state = seen(['443'], morning + 2 * day, seen(['443']), rememberDays);
    const now = morning + 2 * day + hour;
    const { loki } = lokiWith([['22', now - 60]]);
    const check = await checkAlerts({ ...quiet, config, loki, state, sent, now });
    assert.deepEqual(portsOf(check), expected);
  }
});

test('a message has the origin of a new address', async () => {
  const directory = temporary();
  const data = join(directory, 'data');
  const sentTo = join(directory, 'sent');
  const config = configWith(`
storage: { directory: ${data} }
delivery: { file: { directory: ${sentTo} } }`);
  const secrets: Secrets = {
    claude: undefined,
    loki: {},
    ntfy: undefined,
    smtp: undefined,
    webhook: undefined,
  };
  const { loki } = lokiWith([['203.0.113.7', morning + hour]]);
  placeLists(data);
  saveState(statePath(data), seen(['443']));
  await createAlertWatch({ config, secrets, loki, log: () => {}, deliveryWaits: [] })(
    morning + hour,
  );
  const [file] = readdirSync(sentTo);
  assert.match(
    readFileSync(join(sentTo, file!), 'utf8'),
    /! 203\.0\.113\.7 \[Netherlands, Example/,
  );
});

test('sent on the configured ways, again if it did not arrive, and not after a restart', async () => {
  const directory = temporary();
  const data = join(directory, 'data');
  const sentTo = join(directory, 'sent');
  const config = configWith(`
storage: { directory: ${data} }
delivery: { file: { directory: ${sentTo} } }`);
  const secrets: Secrets = {
    claude: undefined,
    loki: {},
    ntfy: undefined,
    smtp: undefined,
    webhook: undefined,
  };
  const { loki } = lokiWith([['22', morning + hour]]);
  const options = { config, secrets, loki, log: () => {}, deliveryWaits: [] };
  await createAlertWatch(options)(morning + hour);
  assert.ok(!existsSync(sentTo), 'no daily run yet');

  saveState(statePath(data), seen(['443']));
  writeFileSync(sentTo, 'a file in the way');
  const watch = createAlertWatch(options);
  await watch(morning + hour);
  assert.deepEqual(loadAlerts(data).alerts, []);
  rmSync(sentTo);
  await watch(morning + hour + 5 * minute);
  assert.deepEqual(readdirSync(sentTo), ['2026-01-02_0805_new.txt']);
  assert.equal(
    readFileSync(join(sentTo, '2026-01-02_0805_new.txt'), 'utf8'),
    'LogBrief: Please have a look\n\nNEW: dpt\n! 22 (1×)\n\nSomething new has turned up\n\n' +
      'The next daily report has the rating.\n',
  );
  assert.equal(loadAlerts(data).alerts.length, 1);

  await watch(morning + hour + 6 * minute);
  await createAlertWatch(options)(morning + hour + 7 * minute);
  assert.equal(readdirSync(sentTo).length, 1);

  saveState(statePath(data), seen(['443', '22'], morning + day));
  await watch(morning + day + 5 * minute);
  assert.deepEqual(loadAlerts(data).alerts, [], 'the daily report has it now');

  config.watch.alerts = false;
  saveState(statePath(data), seen([]));
  await createAlertWatch(options)(morning + hour);
  assert.equal(readdirSync(sentTo).length, 1, 'switched off');
});

test('without a way of delivery an alert is remembered and not repeated', async () => {
  const data = temporary();
  const config = configWith(`storage: { directory: ${data} }`);
  const secrets: Secrets = {
    claude: undefined,
    loki: {},
    ntfy: undefined,
    smtp: undefined,
    webhook: undefined,
  };
  const { loki } = lokiWith([['22', morning + hour]]);
  saveState(statePath(data), seen([]));
  const watch = createAlertWatch({ config, secrets, loki, log: () => {}, deliveryWaits: [] });
  await watch(morning + hour);
  await watch(morning + hour + 5 * minute);
  assert.equal(loadAlerts(data).alerts.length, 1);
});

test('a new device is sent once, even if its address changes afterwards', async () => {
  const config = parseConfig(`
own: { detect: false }
source: { url: 'http://loki:3100' }
queries:
  - name: devices
    logql: '{job="fw"}'
    labels: [ip, mac]
    count: [{ by: [ip, mac], new: alert, new_by: [mac], remember_days: 365 }]`);
  let devices: [ip: string, mac: string][] = [['.5', 'aa']];
  const loki: FakeLoki = {
    ...noSeries,
    query: async (logql) =>
      logql.startsWith('topk')
        ? devices.map(([ip, mac]) => ({ labels: { ip, mac }, value: 1 }))
        : [{ labels: {}, value: devices.length }],
  };
  const window = { start: morning - day, end: morning };
  const daily = await runQuery(loki, config.queries[0]!, window, 500);
  const state = remember(emptyState(), [daily], 0);
  const check = (now: number, sent: Sent) =>
    checkAlerts({ config, log: () => {}, loki, state, sent, now });

  devices = [
    ['.6', 'aa'],
    ['.7', 'bb'],
  ];
  const first = await check(morning + hour, {});
  assert.deepEqual(portsOf(first), ['.7']);
  devices = [['.8', 'bb']];
  assert.equal((await check(morning + 2 * hour, first.sent)).report, undefined);
});
