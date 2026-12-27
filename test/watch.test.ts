import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseConfig, type Secrets } from '../src/config.ts';
import { LokiError } from '../src/loki.ts';
import { runOnce } from '../src/run.ts';
import { serve } from '../src/serve.ts';
import { listReports, loadOutage } from '../src/storage.ts';
import { createLogWatch } from '../src/watch.ts';
import { temporary, type FakeLoki, noSeries } from './helpers.ts';

const secrets: Secrets = {
  claude: undefined,
  loki: {},
  ntfy: undefined,
  smtp: undefined,
  webhook: undefined,
};
const start = Date.UTC(2026, 0, 2, 8) / 1_000;
const minute = 60;

function setUp() {
  const directory = temporary();
  const sent = join(directory, 'sent');
  const data = join(directory, 'data');
  const config = parseConfig(`
own: { detect: false }
source: { url: 'http://loki:3100', heartbeat: '{job="fw"}' }
queries: [{ name: all, logql: '{job="fw"}' }]
watch: { silence: 1h }
claude: { enabled: false }
blocklist: { enabled: false }
storage: { directory: ${data} }
delivery: { file: { directory: ${sent} } }
`);
  /** When lines arrived, in minutes after the start. */
  let arrived = (_minute: number) => true;
  let reachable = (_minute: number) => true;
  const loki: FakeLoki = {
    ...noSeries,
    query: async (logql, time) => {
      const now = (time - start) / minute;
      if (!reachable(now)) throw new LokiError('Loki cannot be reached: x', true);
      const minutes = Number(/\[(\d+)s\]/.exec(logql)![1]) / minute;
      const value = Array.from({ length: minutes }, (_, i) => now - i).filter(arrived).length;
      return value > 0 ? [{ labels: {}, value }] : [];
    },
  };
  const options = { config, secrets, loki, log: () => {}, deliveryWaits: [] };
  const messages = () => {
    try {
      return readdirSync(sent).sort();
    } catch {
      return [];
    }
  };
  return {
    config,
    data,
    sent,
    options,
    messages,
    text: (name: string) => readFileSync(join(sent, name), 'utf8'),
    lines: (when: typeof arrived) => (arrived = when),
    loki: (when: typeof reachable) => (reachable = when),
    watch: () => createLogWatch(options),
  };
}

type Check = (now: number) => Promise<boolean>;
/** Checks every five minutes, from one minute up to another one. */
async function checks(check: Check, from: number, to: number): Promise<void> {
  for (let at = from; at <= to; at += 5) await check(start + at * minute);
}

test('one message when logs stop and one when they are back', async () => {
  const { watch, lines, messages, text, data } = setUp();
  lines((at) => at <= 120 || at > 300);
  const check = watch();
  await checks(check, 0, 175);
  assert.deepEqual(messages(), []);
  await checks(check, 180, 295);
  assert.deepEqual(messages(), ['2026-01-02_1100_logs.txt']);
  assert.equal(
    text('2026-01-02_1100_logs.txt'),
    'LogBrief: Please have a look\n\nNo logs arrive\n\n' +
      'No logs have arrived since about 02/01, 10:00. ' +
      'Loki answers. Is the sender of the logs still running?\n',
  );
  assert.ok(loadOutage(data));
  await checks(check, 300, 400);
  assert.equal(messages().length, 2);
  assert.match(text(messages()[1]!), /Logs arrive again\n\n.*since about 02\/01, 10:00/);
  assert.equal(loadOutage(data), undefined);
  assert.deepEqual(listReports(data), [], 'the daily report stays the last one');
});

test('Loki may be away for a while, but not for long', async () => {
  const { watch, loki, messages, text } = setUp();
  loki((at) => !(at >= 10 && at < 65) && !(at >= 100 && at < 200));
  const check = watch();
  await checks(check, 0, 155);
  assert.deepEqual(messages(), []);
  await checks(check, 160, 195);
  assert.equal(messages().length, 1);
  assert.match(text(messages()[0]!), /since about 02\/01, 09:40\. Loki cannot be reached: x/);
  await checks(check, 200, 300);
  assert.equal(messages().length, 2);
});

test('a restart neither repeats a message nor makes one up', async () => {
  const { watch, lines, messages } = setUp();
  lines(() => false);
  await checks(watch(), 0, 55);
  await checks(watch(), 60, 115);
  assert.deepEqual(messages(), [], 'the hour starts again');
  await checks(watch(), 120, 180);
  assert.equal(messages().length, 1);
  await checks(watch(), 185, 400);
  assert.equal(messages().length, 1);
});

test('the time while the machine was asleep does not count', async () => {
  const { watch, lines, messages } = setUp();
  lines((at) => at <= 60 || at >= 610);
  const check = watch();
  await checks(check, 0, 60);
  await checks(check, 600, 700);
  assert.deepEqual(messages(), []);
});

test('a message that did not arrive is tried again', async () => {
  const { watch, lines, messages, config, data } = setUp();
  lines((at) => at < 0);
  const { directory } = config.delivery.file!;
  writeFileSync(`${data}-blocked`, '');
  config.delivery.file!.directory = join(`${data}-blocked`, 'x');
  const check = watch();
  await checks(check, 0, 70);
  assert.equal(loadOutage(data), undefined);
  config.delivery.file!.directory = directory;
  await checks(check, 75, 100);
  assert.deepEqual(messages(), ['2026-01-02_0915_logs.txt']);
});

test('the daily report names an outage that still goes on', async () => {
  const { watch, lines, options } = setUp();
  lines((at) => at <= 0);
  await checks(watch(), 0, 60);
  const { report } = await runOnce({ ...options, now: start + 120 * minute });
  assert.equal(report.status, 'attention');
  assert.deepEqual(report.problems, ['No logs have arrived since about 02/01, 08:00.']);
  assert.equal(report.sections[0]!.total, 1_320);
});

test('serving checks regularly and before a run, and survives a failing check', async () => {
  const { config, options } = setUp();
  const { report } = await runOnce({ ...options, now: start, dryRun: true });
  let time = Date.UTC(2026, 0, 2, 6, 50) / 1_000; // The run is due at 07:00.
  const begin = time;
  const happened: string[] = [];
  const stop = new AbortController();
  await serve({
    config,
    signal: stop.signal,
    log: () => {},
    clock: () => time,
    wait: async (milliseconds) => {
      time += milliseconds / 1_000;
    },
    check: async (now) => {
      happened.push(`check ${(now - begin) / minute}`);
      if (now - begin >= 15 * minute) stop.abort();
      throw new Error('broken');
    },
    run: async (now) => {
      happened.push(`run ${(now - begin) / minute}`);
      return { report, arrived: true };
    },
  });
  assert.deepEqual(happened, ['check 0', 'check 5', 'check 10', 'run 10', 'check 15']);
});

test('without a way of delivery the outage is remembered and not repeated', async () => {
  const { lines, options, config, data } = setUp();
  lines((at) => at <= 0 || at > 100);
  config.delivery = {};
  const logged: string[] = [];
  const check = createLogWatch({ ...options, log: (message) => logged.push(message) });
  await checks(check, 0, 95);
  assert.deepEqual(loadOutage(data), { since: start });
  await checks(check, 100, 150);
  assert.equal(loadOutage(data), undefined);
  assert.deepEqual(logged, ['No logs arrive', 'Logs arrive again']);
});
