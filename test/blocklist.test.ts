import assert from 'node:assert/strict';
import { readFileSync, utimesSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import {
  blocklistFailure,
  blocklistIn,
  updateBlocklist,
  watchBlocklist,
} from '../src/blocklist.ts';
import { parseConfig } from '../src/config.ts';
import { originsSince } from '../src/own.ts';
import { placeBlocklist, placeLists, temporary } from './helpers.ts';

const day = 86_400_000;
const fileIn = (directory: string) => join(directory, 'blocklist', 'ipsum.txt');
function makeOld(path: string, days: number) {
  const time = (Date.now() - days * day) / 1_000;
  utimesSync(path, time, time);
}

/** A server that answers with this text, which can be changed. */
async function serverWith(t: TestContext, answer: { text: string }) {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(request.url!);
    response.end(answer.text);
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/3.txt` };
}

test('listed public addresses are found', () => {
  const directory = temporary();
  assert.equal(blocklistIn(directory)('203.0.113.7'), false, 'without a list');
  placeBlocklist(directory, '203.0.113.7', '192.168.1.5');
  const isBad = blocklistIn(directory);
  assert.equal(isBad('203.0.113.7'), true);
  for (const other of ['203.0.113.8', '192.168.1.5', 'constructor', ''])
    assert.equal(isBad(other), false, other);
});

test('the list is renewed once a day, without any address', async (t) => {
  const directory = temporary();
  const { asked, url } = await serverWith(t, { text: '203.0.113.7\n' });
  const update = () => updateBlocklist(directory, () => {}, url);
  await Promise.all([update(), update()]);
  await update();
  assert.deepEqual(asked, ['/3.txt']);
  assert.equal(blocklistIn(directory)('203.0.113.7'), true);
  makeOld(fileIn(directory), 1.1);
  await update();
  assert.equal(asked.length, 2);
});

test('something else than a list does not replace it', async (t) => {
  const directory = temporary();
  placeBlocklist(directory, '203.0.113.7');
  makeOld(fileIn(directory), 2);
  const answer = { text: '' };
  const { url } = await serverWith(t, answer);
  const logged: string[] = [];
  for (answer.text of ['', '203.0.113.9\n<html>blocked</html>\n'])
    await updateBlocklist(directory, (message) => logged.push(message), url);
  assert.equal(logged.length, 1, 'the same reason only once');
  assert.match(logged[0]!, /ipsum\.txt.*known attackers.*no list of addresses/);
  assert.equal(readFileSync(fileIn(directory), 'utf8'), '203.0.113.7\n');
  assert.equal(blocklistIn(directory)('203.0.113.7'), true);
  assert.equal(blocklistFailure(directory), undefined, 'the old one is new enough');
});

test('a list older than 14 days accuses nobody, and it says why', async (t) => {
  const directory = temporary();
  placeBlocklist(directory, '203.0.113.7');
  makeOld(fileIn(directory), 15);
  assert.equal(blocklistIn(directory)('203.0.113.7'), false);
  assert.equal(blocklistFailure(directory), undefined, 'not tried yet');
  const answer = { text: 'no' };
  const { asked, url } = await serverWith(t, answer);
  const watch = () => watchBlocklist(directory, () => {}, url);
  await watch();
  await watch();
  assert.equal(asked.length, 1, 'not again at once');
  assert.match(blocklistFailure(directory)!, /no list/);
  answer.text = '203.0.113.8\n';
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 15 * 60_000 });
  await watch();
  assert.equal(blocklistFailure(directory), undefined);
  assert.equal(blocklistIn(directory)('203.0.113.8'), true);
});

test('the list of the image is enough while it is new', async (t) => {
  const image = temporary();
  placeBlocklist(image, '203.0.113.7');
  process.env.LOGBRIEF_LISTS = join(image, 'blocklist');
  t.after(() => delete process.env.LOGBRIEF_LISTS);
  const directory = temporary();
  const { asked, url } = await serverWith(t, { text: 'no' });
  await updateBlocklist(directory, () => {}, url);
  assert.deepEqual(asked, []);
  assert.equal(blocklistIn(directory)('203.0.113.7'), true);
});

test('a mark goes with or without the origin, but never on the own address', () => {
  const directory = temporary();
  placeLists(directory);
  placeBlocklist(directory, '203.0.113.7', '203.0.113.20');
  const find = (more: string) =>
    originsSince(
      parseConfig(`
source: { url: 'http://loki:3100' }
queries: [{ name: a, logql: '{a="b"}' }]
storage: { directory: ${directory} }
own: { detect: false, addresses: [203.0.113.20] }
${more}`),
      0,
    );
  assert.equal(find('')('203.0.113.7')?.country, 'NL');
  assert.equal(find('')('203.0.113.7')?.listed, true);
  assert.deepEqual(find('origin: { enabled: false }')('203.0.113.7'), { listed: true });
  assert.equal(find('blocklist: { enabled: false }')('203.0.113.7')?.listed, undefined);
  assert.deepEqual(find('')('203.0.113.20'), { own: true });
});
