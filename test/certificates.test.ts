import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createSecureContext, createServer } from 'node:tls';
import {
  checkCertificates,
  type CheckOptions,
  domainsIn,
  loadCertificates,
} from '../src/certificates.ts';
import { ConfigError, parseConfig } from '../src/config.ts';
import {
  certificateText,
  draftReport,
  finishReport,
  renderText,
  summaryForClaude,
} from '../src/report.ts';
import { runOnce } from '../src/run.ts';
import { type FakeLoki, noSeries, temporary } from './helpers.ts';

const day = 86_400;
const now = Math.floor(Date.now() / 1_000);

/** A certificate that is valid from now on for some days. */
function certificate(days: number, ...names: string[]) {
  const directory = temporary();
  const [key, cert] = [join(directory, 'key.pem'), join(directory, 'cert.pem')];
  execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
      ...['-keyout', key, '-out', cert, '-days', String(days), '-subj', '/CN=test'],
      ...['-addext', `subjectAltName=${names.map((name) => `DNS:${name}`).join(',')}`],
    ],
    { stdio: 'pipe' },
  );
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

/** What a reverse proxy does: a certificate for each name, and nothing for unknown ones. */
const contexts = new Map(
  [
    { names: ['cloud.example.org'], days: 90 },
    { names: ['a.example.net', '*.example.net'], days: 90 },
    { names: ['short.example.org'], days: 6 },
  ].flatMap(({ names, days }) => {
    const context = createSecureContext(certificate(days, ...names));
    return names.map((name) => [name, context] as const);
  }),
);
const asked: string[] = [];
const server = createServer({
  SNICallback: (name, answer) => {
    asked.push(name);
    const context =
      name === 'wrong.example.org'
        ? contexts.get('cloud.example.org')
        : (contexts.get(name) ?? contexts.get(name.replace(/^[^.]+/, '*')));
    if (context) answer(null, context);
    else answer(new Error('unknown name'));
  },
});
server.on('tlsClientError', () => {});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address() as AddressInfo;
after(() => server.close());

function setUp(certificates: string) {
  const config = parseConfig(`
source: { url: 'http://loki:3100' }
queries:
  - name: visits
    logql: '{job="web"}'
    labels: [client, host]
    count: [{ by: [client] }, { by: [host, client] }]
    connections: { from: client, to: host, kind: reached }
claude: { enabled: false }
origin: { enabled: false }
blocklist: { enabled: false }
own: { detect: false, addresses: [203.0.113.9] }
storage: { directory: ${temporary()} }
certificates: ${certificates}`);
  const logged: string[] = [];
  const options: CheckOptions = { config, now, log: (message) => logged.push(message), port };
  return { config, options, logged, directory: config.storage.directory };
}

const proxied = `{ connect: '127.0.0.1:${port}' }`;

test('warns two weeks before a certificate expires, and after that', async () => {
  const { options, directory } = setUp(proxied);
  const check = (days: number) =>
    checkCertificates({ ...options, now: now + days * day }, ['cloud.example.org']);
  assert.deepEqual(await check(75), []);
  const [soon] = await check(77);
  assert.deepEqual(soon!.domains, ['cloud.example.org']);
  assert.ok(Math.abs(soon!.expires! - (now + 90 * day)) < 60);
  assert.equal((await check(100)).length, 1);
  assert.equal(loadCertificates(directory)['cloud.example.org']!.expires, soon!.expires);
});

test('short-lived certificates have a third of their lifetime', async () => {
  const { options } = setUp(proxied);
  const check = (days: number) =>
    checkCertificates({ ...options, now: now + days * day }, ['short.example.org']);
  assert.equal((await check(2)).length, 0);
  assert.equal((await check(5)).length, 1);
});

test('one warning for all domains of a certificate', async () => {
  const { options } = setUp(proxied);
  const warnings = await checkCertificates({ ...options, now: now + 80 * day }, [
    'a.example.net',
    'b.example.net',
    'cloud.example.org',
  ]);
  assert.deepEqual(warnings.map(({ domains }) => domains).sort(), [
    ['a.example.net', 'b.example.net'],
    ['cloud.example.org'],
  ]);
});

test('connects only to own addresses for names from the logs', async () => {
  const { options, logged, directory } = setUp('{}');
  const late = { ...options, now: now + 80 * day };
  const at = (address: string) => ({ ...late, resolve: async () => [address] });
  const before = asked.length;
  assert.deepEqual(await checkCertificates(at('198.51.100.1'), ['cloud.example.org']), []);
  assert.equal(asked.length, before);
  assert.match(logged[0]!, /own addresses/);
  assert.match(loadCertificates(directory)['cloud.example.org']!.failure!, /own addresses/);
  assert.equal((await checkCertificates(at('127.0.0.1'), ['cloud.example.org'])).length, 1);
});

test('does not report made-up names, and forgets them', async () => {
  const { options, directory } = setUp(proxied);
  const made = ['made-up.example.com', 'wrong.example.org'];
  assert.deepEqual(await checkCertificates({ ...options, now: now + 80 * day }, made), []);
  assert.deepEqual(Object.keys(loadCertificates(directory)), made);
  await checkCertificates(options, ['cloud.example.org']);
  assert.deepEqual(Object.keys(loadCertificates(directory)), ['cloud.example.org']);
});

test('remembers found services for 30 days', async () => {
  const { options, directory } = setUp(proxied);
  await checkCertificates(options, ['cloud.example.org']);
  const later = (days: number) => checkCertificates({ ...options, now: now + days * day }, []);
  assert.deepEqual(await later(29), []);
  assert.ok(loadCertificates(directory)['cloud.example.org']);
  const before = asked.length;
  await later(31);
  assert.equal(asked.length, before);
});

test('reports configured services that cannot be checked', async () => {
  const { options } = setUp(
    `{ connect: '127.0.0.1:${port}', detect: false, domains: [wrong.example.org, '127.0.0.1:1', '127.0.0.1:${port}'] }`,
  );
  const warnings = await checkCertificates(options, ['cloud.example.org']);
  assert.deepEqual(
    warnings.map(({ domains }) => domains[0]),
    ['wrong.example.org', '127.0.0.1:1', `127.0.0.1:${port}`],
  );
  assert.match(warnings[0]!.failure!, /other names/);
  assert.match(warnings[1]!.failure!, /ECONNREFUSED/);
});

test('does nothing when switched off, and saves nothing in a dry run', async () => {
  const off = setUp('{ enabled: false, domains: [cloud.example.org] }');
  assert.deepEqual(await checkCertificates(off.options, ['cloud.example.org']), []);
  const { options, directory } = setUp(proxied);
  await checkCertificates({ ...options, dryRun: true }, ['cloud.example.org']);
  assert.deepEqual(loadCertificates(directory), {});
});

test('takes only domains from the logs', () => {
  const { config } = setUp('{}');
  const entries = [
    ['cloud.example.org', 2],
    ['Other.example.org', 1],
    ['other.example.org', 5],
    ['192.168.1.5', 9],
    ['cloud.example.org:22', 9],
    ['../../etc', 9],
    ['', 9],
  ] as const;
  const result = {
    name: 'visits',
    window: { start: 0, end: 1 },
    total: 1,
    known: 0,
    counts: [
      { by: ['client'], entries: [{ values: ['x.example.org'], count: 1 }] },
      {
        by: ['host', 'client'],
        entries: entries.map(([host, count]) => ({ values: [host, '192.0.2.1'], count })),
      },
    ].map((count) => ({ ...count, without: 0, truncated: false })),
  };
  assert.deepEqual(domainsIn(config, [result]), ['other.example.org', 'cloud.example.org']);
});

test('settings', () => {
  assert.equal(setUp('{}').config.certificates.days, 14);
  for (const wrong of ['https://cloud.example.org', 'cloud.example.org:0', 'a b', 'x:99999'])
    assert.throws(() => setUp(`{ domains: ['${wrong}'] }`), ConfigError);
});

test('a warning changes status and headline, and Claude does not get it', () => {
  const { config } = setUp('{}');
  const draft = {
    ...draftReport(config, now, { start: now - day, end: now }, [], []),
    certificates: [
      { domains: ['cloud.example.org'], expires: now + 12.5 * day },
      { domains: ['a.example.org'], failure: 'no answer' },
    ],
  };
  const rating = (status: 'ok' | 'critical') =>
    finishReport(draft, { status, headline: 'From Claude', summary: '', findings: [] });
  const calm = rating('ok');
  assert.equal(calm.status, 'attention');
  assert.equal(calm.headline, 'A certificate expires soon');
  assert.match(renderText(calm), /- cloud\.example\.org: expires on \S+, in 12 days\n- a\.example/);
  const { status, headline } = rating('critical');
  assert.deepEqual([status, headline], ['critical', 'From Claude']);
  assert.doesNotMatch(JSON.stringify(summaryForClaude(draft, config)), /example\.org/);

  const german = { ...calm, language: 'de' as const };
  assert.match(certificateText(draft.certificates[0]!, german), /läuft am \S+ ab, in 12 Tagen/);
  const expired = { domains: Array.from({ length: 7 }, (_, i) => `${i}.org`), expires: now - 1 };
  assert.match(certificateText(expired, german), /4\.org und 2 weitere: ist am \S+ abgelaufen/);
});

test('a run finds the services, and warns also when Loki fails', async () => {
  const { config, options } = setUp(proxied);
  const loki: FakeLoki = {
    ...noSeries,
    query: async (logql) => {
      const labels: Record<string, string> = logql.startsWith('topk')
        ? { host: 'cloud.example.org', client: '192.0.2.1' }
        : {};
      return [{ labels, value: 3 }];
    },
  };
  const secrets = { claude: undefined, loki: {}, ntfy: undefined, smtp: undefined };
  const run = (one: FakeLoki, at: number) =>
    runOnce({
      ...options,
      config,
      secrets: { ...secrets, webhook: undefined },
      loki: one,
      now: at,
    });
  const { report } = await run(loki, now + 80 * day);
  assert.deepEqual(report.certificates?.[0]?.domains, ['cloud.example.org']);
  assert.equal(report.headline, 'A certificate expires soon');

  const broken = {
    ...loki,
    query: async () => {
      throw new Error('gone');
    },
  };
  const { report: failed } = await run(broken, now + 81 * day);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.certificates?.length, 1);
});
