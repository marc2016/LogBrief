import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadState } from '../src/compare.ts';
import { parseConfig, type Secrets } from '../src/config.ts';
import { LokiError, type Sample } from '../src/loki.ts';
import { failureReport } from '../src/report.ts';
import { type RunOptions, runOnce } from '../src/run.ts';
import { missedRun, Runs, serve } from '../src/serve.ts';
import { listReports, saveReport } from '../src/storage.ts';
import {
  answered,
  fakeClaude,
  fine,
  temporary,
  type FakeLoki,
  noSeries,
  placeBlocklist,
  placeLists,
} from './helpers.ts';

const secrets: Secrets = {
  claude: { variable: 'ANTHROPIC_API_KEY', value: 'k' },
  loki: {},
  ntfy: undefined,
  smtp: undefined,
  webhook: undefined,
};
const start = Date.UTC(2026, 0, 2, 6) / 1_000;
const day = 86_400;

/** A Loki that has these port forwardings and these blocked packets. */
function lokiWith(ports: string[], blocked = 5): FakeLoki {
  return {
    ...noSeries,
    query: async (logql) => {
      const samples = (rows: Record<string, number>, label: string): Sample[] =>
        logql.startsWith('topk')
          ? Object.entries(rows).map(([value, count]) => ({
              labels: { [label]: value },
              value: count,
            }))
          : [{ labels: {}, value: Object.values(rows).reduce((a, b) => a + b, 0) }];
      if (logql.includes('FORWARDFW'))
        return samples(Object.fromEntries(ports.map((port) => [port, 1])), 'dpt');
      return samples(blocked ? { '203.0.113.7': blocked } : {}, 'src');
    },
  };
}

function setUp(more = '') {
  const directory = temporary();
  const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - { name: forwards, logql: '{job="fw"} |= "FORWARDFW"', labels: [dpt], count: [{ by: [dpt], new: alert }] }
  - { name: blocked, logql: '{job="fw"} |= "DROP"', labels: [src], count: [{ by: [src] }] }
storage: { directory: ${join(directory, 'data')} }
${more.includes('origin:') ? '' : 'origin: { enabled: false }'}
${more.includes('blocklist:') ? '' : 'blocklist: { enabled: false }'}
${more.includes('own:') ? '' : 'own: { detect: false }'}
delivery: { file: { directory: ${join(directory, 'sent')} } }
${more}`);
  const claude = fakeClaude(answered(fine));
  const logged: string[] = [];
  const options = (now: number, loki: FakeLoki): RunOptions => ({
    config,
    secrets,
    loki,
    now,
    log: (message) => logged.push(message),
    claudeCommand: claude.command,
    deliveryWaits: [],
  });
  return { directory, config, claude, logged, options };
}

test('from the first run to a new opening', async () => {
  const { directory, claude, options, config } = setUp();
  const first = await runOnce(options(start, lokiWith(['443'])));
  assert.equal(first.report.status, 'ok');
  assert.equal(first.arrived, true);

  const second = await runOnce(options(start + day, lokiWith(['443', '22'])));
  assert.equal(second.report.status, 'attention');
  assert.deepEqual(
    second.report.alerts.map(({ fields }) => fields),
    [[['dpt', '22']]],
  );
  assert.match(
    readFileSync(join(directory, 'sent', '2026-01-03_0600.txt'), 'utf8'),
    /NEW: dpt\n! 22 \(1×\)/,
  );
  assert.deepEqual(listReports(config.storage.directory), ['2026-01-03_0600', '2026-01-02_0600']);
  assert.ok(!claude.calls().some(({ input }) => input.includes('203.0.113.7')));

  const third = await runOnce(options(start + 2 * day, lokiWith(['443', '22'])));
  assert.equal(third.report.status, 'ok');
});

test('Claude does not get a query with claude: false', async () => {
  const { claude, options, config } = setUp();
  config.queries[0]!.claude = false;
  await runOnce(options(start, lokiWith(['443'])));
  const { report } = await runOnce(options(start + day, lokiWith(['443', '31337'])));
  assert.equal(report.status, 'attention');
  assert.deepEqual(report.alerts[0]!.fields, [['dpt', '31337']]);
  assert.equal(report.sections.length, 2);
  const calls = claude.calls();
  assert.equal(calls.length, 2);
  assert.ok(calls.every(({ input }) => input.includes('blocked') && !/31337|forwards/.test(input)));
});

test('the report has the origin of an address, and Claude only if wanted', async () => {
  for (const wanted of [false, true]) {
    const { directory, claude, options, config } = setUp(`origin: { claude: ${wanted} }`);
    placeLists(config.storage.directory);
    const { report } = await runOnce(options(start, lokiWith(['443'])));
    assert.deepEqual(Object.keys(report.origins!), ['203.0.113.7']);
    const text = readFileSync(join(directory, 'sent', '2026-01-02_0600.txt'), 'utf8');
    assert.match(text, /- 203\.0\.113\.7 \[Netherlands, Example <b>Hosting<\/b> B\.V\.\] \(5×\)/);
    const [call] = claude.calls();
    assert.equal(call!.input.includes('Netherlands'), wanted);
    assert.ok(!call!.input.includes('203.0.113.7'));
  }
});

test('Claude learns that an address is on the blocklist, but not which one', async () => {
  const { directory, claude, options, config } = setUp('blocklist: {}');
  placeBlocklist(config.storage.directory, '203.0.113.7');
  const { report } = await runOnce(options(start, lokiWith(['443'])));
  assert.deepEqual(report.origins, { '203.0.113.7': { listed: true } });
  assert.deepEqual(report.gotThrough, [], 'the firewall blocked it');
  assert.equal(report.status, 'ok');
  const text = readFileSync(join(directory, 'sent', '2026-01-02_0600.txt'), 'utf8');
  assert.match(text, /- 203\.0\.113\.7 \[on a blocklist\] \(5×\)/);
  const [call] = claude.calls();
  assert.match(call!.input, /"src \(blocklist\)": ?"yes"/);
  assert.ok(!call!.input.includes('203.0.113.7'));
});

test('Claude learns what got through from the blocklist, unless the query is not for it', async () => {
  for (const visible of [true, false]) {
    const { claude, options, config } = setUp('blocklist: {}');
    placeBlocklist(config.storage.directory, '203.0.113.7');
    const connections = { from: 'src', to: 'src', kind: 'reached' as const };
    const queries = config.queries.map((one) =>
      one.name === 'blocked' ? { ...one, connections, claude: visible } : one,
    );
    const { report } = await runOnce({
      ...options(start, lokiWith(['443'])),
      config: { ...config, queries },
    });
    assert.equal(report.gotThrough!.length, 1);
    const { input } = claude.calls()[0]!;
    assert.equal(/"reached_from_blocklist": ?\[\s*\{/.test(input), visible);
  }
});

test('the own address is marked, and Claude knows it without seeing it', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('203.0.113.7'));
  const { directory, claude, options } = setUp('own: { detect: true }');
  await runOnce(options(start, lokiWith(['443'])));
  const text = readFileSync(join(directory, 'sent', '2026-01-02_0600.txt'), 'utf8');
  assert.match(text, /- 203\.0\.113\.7 \[own address\] \(5×\)/);
  const [call] = claude.calls();
  assert.match(call!.input, /"src \(own\)": ?"yes"/);
  assert.ok(!call!.input.includes('203.0.113.7'));
});

test('what could not be sent is new again in the next run', async () => {
  const { directory, options, config } = setUp();
  await runOnce(options(start, lokiWith(['443'])));
  const blocked = join(directory, 'blocked');
  writeFileSync(blocked, '');
  const broken = options(start + day, lokiWith(['443', '22']));
  broken.config = { ...config, delivery: { file: { directory: join(blocked, 'x') } } };
  assert.equal((await runOnce(broken)).arrived, false);
  const next = await runOnce(options(start + day + 900, lokiWith(['443', '22'])));
  assert.equal(next.report.alerts.length, 1);
});

test('without any delivery, a saved report counts as arrived', async () => {
  const { directory, options, config } = setUp();
  const at = (now: number, ports: string[]) => {
    const one = options(now, lokiWith(ports));
    one.config = { ...config, delivery: {} };
    return one;
  };
  assert.equal((await runOnce(at(start, ['443']))).arrived, true);
  const second = await runOnce(at(start + day, ['443', '22']));
  assert.equal(second.report.alerts.length, 1);
  assert.equal(listReports(config.storage.directory).length, 2);
  assert.equal((await runOnce(at(start + 2 * day, ['443', '22']))).report.alerts.length, 0);
  assert.ok(!existsSync(join(directory, 'sent')));
});

test('an empty Loki is reported and changes nothing that was remembered', async () => {
  const { options, config } = setUp();
  await runOnce(options(start, lokiWith(['443'])));
  const before = loadState(join(config.storage.directory, 'state.json'));
  const { report, arrived } = await runOnce(options(start + day, lokiWith([], 0)));
  assert.equal(report.status, 'failed');
  assert.equal(report.headline, 'No logs arrive');
  assert.equal(arrived, true);
  assert.deepEqual(loadState(join(config.storage.directory, 'state.json')), before);
});

test('one failing query leaves the others, all failing is a failure', async () => {
  const { options } = setUp();
  const good = lokiWith(['443']);
  const partly: FakeLoki = {
    ...noSeries,
    query: async (logql, time) => {
      if (logql.includes('DROP')) throw new LokiError('too much');
      return good.query(logql, time);
    },
  };
  const { report } = await runOnce(options(start, partly));
  assert.equal(report.status, 'attention');
  assert.deepEqual(report.problems, ['"blocked" could not be queried: too much']);

  const dead: FakeLoki = {
    ...noSeries,
    query: () => Promise.reject(new LokiError('Loki cannot be reached: x')),
  };
  const failed = await runOnce(options(start + day, dead));
  assert.equal(failed.report.status, 'failed');
  assert.deepEqual(failed.report.problems, ['Loki cannot be reached: x']);
});

test('the counts over the period are kept, and only missing if they fail', async () => {
  const { options } = setUp();
  const good: FakeLoki = { ...lokiWith(['443']), series: async (_, start) => [[start, 1]] };
  const { report } = await runOnce(options(start, good));
  assert.deepEqual(report.sections[0]!.timeline, {
    step: 3_600,
    counts: [1, ...new Array<number>(23).fill(0)],
  });

  const failing = { ...good, series: () => Promise.reject(new LokiError('too much')) };
  const without = (await runOnce(options(start + day, failing))).report;
  assert.equal(without.sections[0]!.timeline, undefined);
  assert.equal(without.sections[0]!.total, 1);
  assert.deepEqual(without.problems, []);
});

test('without lines for the heartbeat the other queries are not even asked', async () => {
  const { options, config } = setUp();
  config.source.heartbeat = '{job="fw"} |= "alive"';
  const asked: string[] = [];
  const loki: FakeLoki = { ...noSeries, query: async (logql) => (asked.push(logql), []) };
  const { report } = await runOnce(options(start, loki));
  assert.equal(report.headline, 'No logs arrive');
  assert.equal(asked.length, 1);
});

test('a dry run leaves no trace', async () => {
  const { directory, options } = setUp();
  const { report } = await runOnce({ ...options(start, lokiWith(['443'])), dryRun: true });
  assert.equal(report.status, 'ok');
  assert.deepEqual(readdirSync(directory), []);
});

test('a failure to save does not stop the sending, and old reports go', async () => {
  const { directory, options, config } = setUp('');
  writeFileSync(join(directory, 'data'), 'a file in the way');
  const result = runOnce(options(start, lokiWith(['443'])));
  await assert.rejects(result, /EEXIST|ENOTDIR/, 'the state cannot be kept');
  assert.ok(existsSync(join(directory, 'sent')), 'but the report was sent');

  const other = setUp();
  const { report } = await runOnce(other.options(start, lokiWith([])));
  saveReport(other.config.storage.directory, { ...report, created: start - 100 * day });
  assert.equal(listReports(other.config.storage.directory).length, 2);
  await runOnce(other.options(start + 60, lokiWith([])));
  assert.deepEqual(listReports(other.config.storage.directory), [
    '2026-01-02_0601',
    '2026-01-02_0600',
  ]);
  assert.ok(config);
});

test('serving runs on time, makes up for a missed run and repeats what was not sent', async () => {
  const { config, options } = setUp();
  let time = start + 3_600;
  assert.equal(missedRun(config, time), false, 'nothing was missed before the first run');
  await runOnce(options(start, lokiWith(['443'])));

  const { report } = await runOnce({ ...options(start, lokiWith([])), dryRun: true });
  const ran: number[] = [];
  const stop = new AbortController();
  const answers = [true, false, true];
  time = start + 2 * day; // 06:00, and the time in the configuration is 07:00 UTC.
  await serve({
    config,
    signal: stop.signal,
    log: () => {},
    clock: () => time,
    wait: async (milliseconds) => {
      time += milliseconds / 1_000;
    },
    run: async (now) => {
      ran.push(now);
      if (ran.length === 3) stop.abort();
      return { report, arrived: answers[ran.length - 1]! };
    },
  });
  assert.deepEqual(ran, [start + 2 * day, start + 2 * day + 3_600, start + 2 * day + 3_600 + 900]);
});

test('new settings while serving are no missed run', async () => {
  const { config, options } = setUp();
  await runOnce(options(start, lokiWith(['443'])));
  const { report } = await runOnce({ ...options(start, lokiWith([])), dryRun: true });
  let time = start + 2 * day;
  const ran: number[] = [];
  const stop = new AbortController();
  await serve({
    config,
    makeUp: false,
    signal: stop.signal,
    log: () => {},
    clock: () => time,
    wait: async (milliseconds) => {
      time += milliseconds / 1_000;
    },
    run: async (now) => {
      ran.push(now);
      stop.abort();
      return { report, arrived: true };
    },
  });
  assert.deepEqual(ran, [start + 2 * day + 3_600]);
});

/** Lets the service run until the clock shows `end`, with a request at each of these times. */
async function serveUntil(end: number, asked: number[], arrived: (now: number) => boolean) {
  const { config } = setUp('schedule: { timezone: UTC }');
  const report = failureReport(config, start, { start: 0, end: start }, 'empty', []);
  const runs = new Runs();
  const stop = new AbortController();
  const ran: number[] = [];
  const accepted: boolean[] = [];
  const open = [...asked];
  let time = start;
  await serve({
    config,
    runs,
    signal: stop.signal,
    log: () => {},
    clock: () => time,
    wait: async (milliseconds) => {
      time += milliseconds / 1_000;
      if (open.length > 0 && open[0]! <= time) {
        open.shift();
        accepted.push(runs.request(time));
      }
      if (time > end) stop.abort();
    },
    run: async (now) => {
      ran.push(now - start);
      assert.ok(runs.busy);
      assert.equal(runs.request(now + 3_600), false, 'never two at the same time');
      return { report, arrived: arrived(now - start) };
    },
  });
  assert.ok(!runs.busy);
  return { ran, accepted };
}

test('a report that somebody asks for comes at once, and the daily one stays', async () => {
  // The daily run is at 07:00, an hour after the start.
  const { ran, accepted } = await serveUntil(
    start + 7_200,
    [start + 600, start + 630, start + 660],
    () => true,
  );
  assert.deepEqual(accepted, [true, false, true]);
  assert.deepEqual(ran, [600, 660, 3_600]);
});

test('checks and runs asked for never happen at the same time', async () => {
  const { config } = setUp('watch: { every: 5m }');
  const report = failureReport(config, start, { start: 0, end: start }, 'empty', []);
  const runs = new Runs();
  const stop = new AbortController();
  const events: string[] = [];
  let time = start;
  let checks = 0;
  await serve({
    config,
    runs,
    signal: stop.signal,
    log: () => {},
    clock: () => time,
    wait: async (milliseconds) => {
      time += milliseconds / 1_000;
    },
    check: async () => {
      events.push('check');
      if (++checks === 2) assert.ok(runs.request(time));
      if (checks === 3) stop.abort();
      await Promise.resolve();
      events.push('checked');
    },
    run: async () => {
      events.push('run');
      await Promise.resolve();
      events.push('ran');
      return { report, arrived: true };
    },
  });
  assert.deepEqual(events.slice(0, 8), [
    ...['check', 'checked', 'check', 'checked'],
    ...['run', 'ran', 'check', 'checked'],
  ]);
});

test('a report asked for that cannot be sent is not repeated', async () => {
  const { ran } = await serveUntil(start + 7_200, [start + 600], (now) => now !== 600);
  assert.deepEqual(ran, [600, 3_600]);
});

test('a report asked for replaces the repetition of a failed one', async () => {
  const { ran } = await serveUntil(start + 7_200, [start + 3_900], (now) => now !== 3_600);
  assert.deepEqual(ran, [3_600, 3_900]);
});
