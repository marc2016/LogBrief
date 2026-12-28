import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test } from 'node:test';
import { ConfigError, findSecrets, parseConfig } from '../src/config.ts';
import { failureReport, renderText, reportTitle } from '../src/report.ts';
import { serve } from '../src/serve.ts';
import {
  createSign,
  createSignServer,
  readWatchdog,
  Watch,
  watchdogMessage,
} from '../src/watchdog.ts';
import { temporary } from './helpers.ts';

const token = '0123456789abcdef';
const pushover = { PUSHOVER_TOKEN: 'a'.repeat(30), PUSHOVER_USER: 'u'.repeat(30) };
const start = Date.UTC(2026, 0, 2, 8) / 1_000;
const minute = 60;

function setUp(directory = temporary()) {
  let time = 0;
  /** How far the clock of the machine is off. */
  let shift = 0;
  let works = true;
  const sent: string[] = [];
  const make = () =>
    new Watch({
      after: 60 * minute,
      directory,
      language: 'en',
      timezone: 'UTC',
      log: () => {},
      now: () => start + time + shift,
      elapsed: () => time,
      send: async (message) => {
        if (works) sent.push(`${time / minute} ${message.headline}: ${message.note}`);
        return works;
      },
    });
  let watch = make();
  return {
    sent,
    restart: () => (watch = make()),
    shift: (seconds: number) => (shift = seconds),
    works: (does: boolean) => (works = does),
    /** Checks every minute up to one, with a sign every five if there are any. */
    async until(end: number, signs: boolean) {
      for (; time <= end * minute; time += minute) {
        if (signs && time % (5 * minute) === 0) watch.sign();
        await watch.check();
      }
    },
  };
}

test('one message each when signs come for the first time, stop, and are back', async () => {
  const { sent, until } = setUp();
  await until(100, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!, /^0 The watchdog is on guard: /);
  await until(158, false);
  assert.equal(sent.length, 1);
  await until(400, false);
  assert.equal(sent.length, 2);
  assert.match(sent[1]!, /^160 LogBrief is not heard from: .* at about 02\/01, 09:40\. /);
  await until(500, true);
  assert.deepEqual(sent.slice(2), [
    '405 LogBrief is heard from again: It had been silent since about 02/01, 09:40.',
  ]);
});

test('without any sign at all, the message says what to look at', async () => {
  const { sent, until } = setUp();
  await until(200, false);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!, /^60 LogBrief is not heard from: No sign of life has come since/);
});

test('a restart neither repeats a message nor makes one up', async () => {
  const { sent, until, restart } = setUp();
  await until(100, true);
  restart();
  await until(155, false);
  assert.equal(sent.length, 1, 'the hour starts again');
  await until(170, false);
  assert.equal(sent.length, 2);
  restart();
  await until(400, false);
  assert.equal(sent.length, 2);
  await until(420, true);
  assert.equal(sent.length, 3);
});

test('a clock that is set later is no silence', async () => {
  const { sent, until, shift } = setUp();
  await until(10, true);
  shift(86_400);
  await until(30, false);
  assert.equal(sent.length, 1);
});

test('a message that did not arrive is tried again, unless it is out of date', async () => {
  const { sent, until, works } = setUp();
  await until(0, true);
  works(false);
  await until(100, false);
  await until(110, true);
  works(true);
  await until(120, true);
  assert.equal(sent.length, 1, 'nobody has to know any more');
  works(false);
  await until(200, false);
  works(true);
  await until(210, false);
  assert.equal(sent.length, 2);
});

test('the settings of the watchdog', () => {
  const env = { WATCHDOG_TOKEN: token, ...pushover };
  const { after, config, secrets } = readWatchdog({
    ...env,
    WATCHDOG_AFTER: '90m',
    WATCHDOG_LANGUAGE: 'de',
    TZ: 'Europe/Berlin',
  });
  assert.equal(after, 5_400);
  assert.equal(config.claude.language, 'de');
  assert.equal(config.schedule.timezone, 'Europe/Berlin');
  assert.deepEqual(Object.keys(config.delivery), ['pushover']);
  assert.equal(secrets.pushover?.token, pushover.PUSHOVER_TOKEN);
  const ntfy = readWatchdog({
    WATCHDOG_TOKEN: token,
    NTFY_TOPIC: 'topic',
    NTFY_SERVER: 'https://ntfy.example.org',
  });
  assert.equal(ntfy.config.delivery.ntfy?.server, 'https://ntfy.example.org');
  assert.equal(ntfy.after, 3_600);

  const wrong = (values: NodeJS.ProcessEnv, expected: RegExp) =>
    assert.throws(
      () => readWatchdog(values),
      (error) => error instanceof ConfigError && expected.test(error.problems.join('\n')),
    );
  wrong({ ...env, WATCHDOG_TOKEN: 'short' }, /WATCHDOG_TOKEN must/);
  wrong({ ...env, WATCHDOG_AFTER: '5m' }, /WATCHDOG_AFTER must/);
  wrong({ ...env, WATCHDOG_AFTER: 'soon' }, /WATCHDOG_AFTER must/);
  wrong({ ...env, WATCHDOG_LANGUAGE: 'fr' }, /claude\.language/);
  wrong({ WATCHDOG_TOKEN: token }, /Nothing to send a message with/);
  wrong({ ...env, PUSHOVER_USER: '' }, /PUSHOVER_USER is missing/);
});

test('the messages read well in both languages', () => {
  for (const language of ['de', 'en'] as const)
    for (const news of ['met', 'down', 'back'] as const) {
      const message = watchdogMessage({ language, timezone: 'UTC' }, news, start + 9, start);
      assert.ok(renderText(message).startsWith(message.headline));
      assert.match(reportTitle(message), /^LogBrief: /);
    }
});

test('only the right address counts as a sign, and failures are logged once', async (context) => {
  let signs = 0;
  const server = createSignServer(token, () => signs++).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  const address = `http://127.0.0.1:${port}`;
  const logged: string[] = [];
  const log = (message: string) => logged.push(message);
  await createSign(`${address}/${token}`, log)();
  assert.equal(signs, 1);
  assert.equal(logged.length, 0);
  for (const path of ['', '/', `/${token}x`, `/x/${token}`]) {
    const wrong = createSign(address + path, log);
    await wrong();
    await wrong();
    assert.deepEqual(logged.splice(0), ['The watchdog cannot be reached: answer 404']);
  }
  assert.equal(signs, 1);

  const gone = createSignServer(token, () => {}).listen(0, '127.0.0.1');
  await once(gone, 'listening');
  const free = (gone.address() as AddressInfo).port;
  gone.close();
  await once(gone, 'close');
  await createSign(`http://127.0.0.1:${free}/${token}`, log)();
  assert.match(logged[0]!, /cannot be reached: .*ECONNREFUSED/);
  assert.ok(!logged[0]!.includes(token));
});

test('LogBrief stops its signs while a report that was due is missing', async () => {
  const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries: [{ name: all, logql: '{job="fw"}' }]
schedule: { time: '09:00', weekly: 'off' }
claude: { enabled: false }
storage: { directory: ${join(temporary(), 'data')} }
`);
  const report = failureReport(config, start, { start: 0, end: start }, 'empty', []);
  const stop = new AbortController();
  const signs: number[] = [];
  let time = start;
  const day = 24 * 60;
  await serve({
    config,
    signal: stop.signal,
    log: () => {},
    clock: () => time,
    wait: async (milliseconds) => {
      time += milliseconds / 1_000;
      if (time > start + (2 * day + 120) * minute) stop.abort();
    },
    sign: () => signs.push((time - start) / minute),
    // Nothing arrives on the first day.
    run: async (now) => ({ report, arrived: now - start > day * minute }),
  });
  const between = (from: number, to: number) => signs.filter((at) => at > from && at < to).length;
  assert.equal(signs[0], 0);
  assert.equal(between(0, 60), 11);
  assert.equal(between(60, day + 60), 0, 'also after the last attempt');
  assert.ok(between(day + 59, day + 120) >= 11);
});

test('the address of the watchdog is checked', () => {
  const config = parseConfig(`{ source: { url: 'http://loki:3100' }, claude: { enabled: false } }`);
  const find = (WATCHDOG_URL: string) => findSecrets(config, { WATCHDOG_URL });
  const url = `http://192.168.2.10:3103/${token}`;
  assert.deepEqual(find(url).secrets.watchdog, { url });
  assert.deepEqual(find('').problems, []);
  for (const wrong of ['192.168.2.10:3103/x', 'ftp://x/y', 'http://a:b@192.168.2.10/'])
    assert.equal(find(wrong).problems.length, 1, wrong);
});
