import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { parseConfig } from '../src/config.ts';
import { originsSince, updateOwnAddress, watchOwnAddress } from '../src/own.ts';
import { placeLists, temporary } from './helpers.ts';

const now = Date.UTC(2026, 0, 2, 6) / 1_000;
const hour = 3_600;
const day = 24 * hour;

const configWith = (more = '', directory = temporary()) =>
  parseConfig(`
source: { url: 'http://loki:3100' }
queries: [{ name: all, logql: '{job="fw"}' }]
storage: { directory: ${directory} }
${more}`);

/** Answers with these texts one after the other, and counts how often it was asked. */
function service(t: TestContext, ...answers: (string | Error)[]) {
  return t.mock.method(globalThis, 'fetch', async () => {
    const answer = answers.shift()!;
    if (answer instanceof Error) throw answer;
    return new Response(answer);
  }).mock;
}

const ignore = () => {};

test('the own address goes before its country and provider', async (t) => {
  service(t, '203.0.113.7\n');
  const config = configWith();
  placeLists(config.storage.directory);
  assert.equal(originsSince(config, now - day)('203.0.113.7')?.country, 'NL');
  const logged: string[] = [];
  await updateOwnAddress(config, now, (message) => logged.push(message));
  const find = originsSince(config, now - day);
  assert.deepEqual(find('203.0.113.7'), { own: true });
  assert.equal(find('203.0.113.8')?.provider, 'ONLYHANDLE');
  for (const other of ['constructor', 'fe80::1%eth0', '']) assert.equal(find(other), undefined);
  assert.deepEqual(logged, ['The own public address is now 203.0.113.7']);
});

test('after a change, the earlier address counts for the logs of its time', async (t) => {
  service(t, '203.0.113.20', '203.0.113.21');
  const config = configWith();
  await updateOwnAddress(config, now, ignore);
  await updateOwnAddress(config, now + 5 * hour, ignore);
  const ownSince = (since: number) =>
    ['203.0.113.20', '203.0.113.21'].filter((one) => originsSince(config, since)(one)?.own);
  assert.deepEqual(ownSince(now - day), ['203.0.113.20', '203.0.113.21']);
  assert.deepEqual(ownSince(now + 2 * hour), ['203.0.113.21']);
});

test('without a useful answer, what is known stays', async (t) => {
  const answers = [new Error('offline'), '<html>login</html>', '192.168.1.1', '2001:db8::1'];
  service(t, '203.0.113.20', ...answers);
  const config = configWith();
  const logged: string[] = [];
  for (let i = 0; i <= answers.length; i++)
    await updateOwnAddress(config, now + i, (message) => logged.push(message));
  assert.equal(logged.length, 1 + answers.length);
  assert.match(logged[1]!, /could not be found out: offline/);
  assert.ok(logged.slice(2).every((line) => line.endsWith('no public address')));
  assert.deepEqual(originsSince(config, now)('203.0.113.20'), { own: true });
  assert.equal(originsSince(config, now)('192.168.1.1'), undefined);
});

test('between the reports it asks once an hour, also after a failure', async (t) => {
  const asked = service(t, new Error('offline'), '203.0.113.20');
  const config = configWith();
  await watchOwnAddress(config, now, ignore);
  await watchOwnAddress(config, now + hour - 1, ignore);
  assert.equal(asked.callCount(), 1);
  await watchOwnAddress(config, now + hour, ignore);
  assert.equal(asked.callCount(), 2);
});

test('switched off, nobody is asked, and only the listed addresses count', async (t) => {
  const asked = service(t, '203.0.113.20');
  const directory = temporary();
  await updateOwnAddress(configWith('', directory), now, ignore);
  const off = configWith(
    "own: { detect: false, addresses: [198.51.100.4, '2001:db8:1::/56'] }",
    directory,
  );
  await updateOwnAddress(off, now + day, ignore);
  assert.equal(asked.callCount(), 1);
  const find = originsSince(off, now);
  assert.equal(find('203.0.113.20'), undefined);
  assert.deepEqual(find('198.51.100.4'), { own: true });
  assert.deepEqual(find('2001:db8:1:0:abcd::1'), { own: true });
  assert.equal(find('2001:db8:2::1'), undefined);
});

test('a damaged file is replaced', async (t) => {
  service(t, '203.0.113.20');
  const config = configWith();
  writeFileSync(join(config.storage.directory, 'own-addresses.json'), 'broken');
  assert.equal(originsSince(config, now)('203.0.113.20'), undefined);
  await updateOwnAddress(config, now, ignore);
  assert.deepEqual(originsSince(config, now)('203.0.113.20'), { own: true });
});
