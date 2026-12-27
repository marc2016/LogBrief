import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAlertWatch } from '../src/alerts.ts';
import { checkBursts } from '../src/bursts.ts';
import { emptyState, saveState } from '../src/compare.ts';
import { parseConfig, type Secrets } from '../src/config.ts';
import { createLoki, LokiError } from '../src/loki.ts';
import { loadAlerts, statePath } from '../src/storage.ts';
import { type FakeLoki, noSeries, temporary } from './helpers.ts';

const start = Date.UTC(2026, 0, 2, 7) / 1_000;
const minute = 60;
const hour = 60 * minute;

const secrets: Secrets = {
  claude: undefined,
  loki: {},
  ntfy: undefined,
  smtp: undefined,
  webhook: undefined,
};

const configWith = (more = '', job = 'logins') =>
  parseConfig(`
own: { detect: false }
source: { url: 'http://loki:3100' }
queries:
  - name: failures
    title: Failed logins
    logql: '{job="${job}"}'
    parse: { regex: 'user (?P<user>\\S+) from (?P<client>\\S+)' }
    count: [{ by: [client], new: ignore, burst: { lines: 5, within: 10m } }, { by: [user] }]
${more}`);

/** A Loki with these failed logins that counts them like the real one. */
function lokiWith(failures: [client: string, time: number][]) {
  const asked: string[] = [];
  const loki: FakeLoki = {
    ...noSeries,
    query: () => Promise.reject(new Error('not asked for')),
    groups: async (logql, from, to, step) => {
      asked.push(logql);
      const within = Number(/\[(\d+)s\]/.exec(logql)![1]);
      const lines = Number(/>= (\d+)/.exec(logql)![1]);
      return [...new Set(failures.map(([client]) => client))].flatMap((client) => {
        const points: [number, number][] = [];
        for (let at = from; at <= to; at += step) {
          const count = failures.filter(
            ([one, time]) => one === client && time > at - within && time <= at,
          ).length;
          if (count >= lines) points.push([at, count]);
        }
        return points.length > 0 ? [{ labels: { client }, points }] : [];
      });
    },
  };
  return { loki, asked };
}

const many = (client: string, from: number, count: number, every = 10) =>
  Array.from({ length: count }, (_, i): [string, number] => [client, from + i * every]);

const quiet = { config: configWith(), log: () => {} };
const clientsOf = ({ found }: Awaited<ReturnType<typeof checkBursts>>) =>
  found.map(({ fields }) => fields[0]![1]);

test('many lines within a short time are found, few or slow ones are not', async () => {
  const { loki, asked } = lokiWith([
    ...many('203.0.113.1', start, 7),
    ...many('203.0.113.2', start, 4),
    ...many('203.0.113.3', start - hour, 9, 5 * minute),
  ]);
  const check = await checkBursts({ ...quiet, loki, now: start + 2 * minute, sent: {} });
  assert.deepEqual(check.found, [
    {
      query: 'failures',
      title: 'Failed logins: client',
      fields: [['client', '203.0.113.1']],
      count: 7,
      isNew: false,
      within: 600,
    },
  ]);
  assert.equal(asked.length, 1, 'only counts with burst');
});

test('known entries are left out', async () => {
  const { loki, asked } = lokiWith([]);
  const config = configWith('known: [{ label: x, match: { client: 192.168.1.9 } }]');
  await checkBursts({ ...quiet, config, loki, now: start, sent: {} });
  assert.match(asked[0]!, /client != ip\("192\.168\.1\.9"\)/);
});

test('a burst that goes on is reported once a day', async () => {
  const { loki } = lokiWith(many('203.0.113.1', start, 30 * 60, minute));
  let sent = {};
  const reported: number[] = [];
  for (let now = start; now < start + 30 * hour; now += 5 * minute) {
    const check = await checkBursts({ ...quiet, loki, now, sent });
    if (check.found.length > 0) reported.push((now - start) / minute);
    ({ sent } = check);
  }
  assert.deepEqual(reported, [5, 5 + 24 * 60]);
});

test('a burst between two checks and one during a failed check are found', async () => {
  const first = await checkBursts({ ...quiet, loki: lokiWith([]).loki, now: start, sent: {} });
  const logged: string[] = [];
  const failed = await checkBursts({
    ...quiet,
    loki: { groups: () => Promise.reject(new LokiError('too much')) },
    log: (message) => logged.push(message),
    now: start + 30 * minute,
    sent: first.sent,
  });
  assert.deepEqual(failed, { found: [], sent: first.sent });
  assert.deepEqual(logged, ['Bursts of failures: too much']);
  const { loki } = lokiWith(many('203.0.113.1', start + 10 * minute, 5));
  const next = await checkBursts({ ...quiet, loki, now: start + hour, sent: failed.sent });
  assert.deepEqual(clientsOf(next), ['203.0.113.1']);
});

test('sent at once, also before the first daily run, and not again after a restart', async () => {
  const directory = temporary();
  const data = join(directory, 'data');
  const sentTo = join(directory, 'sent');
  const config = configWith(`
storage: { directory: ${data} }
delivery: { file: { directory: ${sentTo} } }`);
  const { loki } = lokiWith(many('203.0.113.1', start, 7));
  const options = { config, secrets, loki, log: () => {}, deliveryWaits: [] };
  const now = start + 2 * minute;
  await createAlertWatch(options)(now);
  assert.equal(
    readFileSync(join(sentTo, readdirSync(sentTo)[0]!), 'utf8'),
    'LogBrief: Please have a look\n\n' +
      'Many within 10 minutes: Failed logins: client\n! client 203.0.113.1 (7×)\n\n' +
      'Something is piling up\n\nThe next daily report has the rating.\n',
  );
  assert.equal(loadAlerts(data).alerts.length, 1);

  saveState(statePath(data), emptyState());
  await createAlertWatch(options)(now + 5 * minute);
  assert.equal(readdirSync(sentTo).length, 1);
});

test('alerts switched off also switch off bursts', async () => {
  const directory = temporary();
  const config = configWith(`
storage: { directory: ${directory} }
watch: { alerts: false }
delivery: { file: { directory: ${join(directory, 'sent')} } }`);
  const { loki } = lokiWith(many('203.0.113.1', start, 7));
  await createAlertWatch({ config, secrets, loki, log: () => {} })(start + 2 * minute);
  assert.ok(!existsSync(join(directory, 'sent')));
});

const url = process.env.LOKI_TEST_URL;
test('finds a burst in a real Loki', { skip: !url && 'LOKI_TEST_URL is not set' }, async () => {
  const job = `logbrief-test-${Date.now()}`;
  const now = Math.floor(Date.now() / 1_000);
  const values = [
    ...many('203.0.113.1', now - 2 * minute, 7),
    ...many('203.0.113.2', now - 2 * minute, 4),
  ].map(([client, time], i) => [`${time * 1e9 + i * 1_000}`, `user x${i} from ${client}`]);
  const pushed = await fetch(`${url}/loki/api/v1/push`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ streams: [{ stream: { job }, values }] }),
  });
  assert.equal(pushed.status, 204, await pushed.text());
  const loki = createLoki({ url: url!, timeout_seconds: 30, max_series: 500 }, {});
  const config = configWith('', job);
  const check = await checkBursts({ config, loki, now, sent: {}, log: assert.fail });
  assert.deepEqual(clientsOf(check), ['203.0.113.1']);
  assert.equal(check.found[0]!.count, 7);
});
