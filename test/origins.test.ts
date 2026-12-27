import assert from 'node:assert/strict';
import { readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import {
  originsFailure,
  originsIn,
  originText,
  updateOrigins,
  watchOrigins,
} from '../src/origins.ts';
import { addressList, countryList, placeLists, providerList, temporary } from './helpers.ts';

/** A server with the lists, or with something else. */
async function serverWith(t: TestContext, files: Record<string, Buffer | string>) {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    const name = request.url!.slice(1);
    asked.push(name);
    response.statusCode = name in files ? 200 : 404;
    response.end(files[name]);
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const both = { 'user-country.mmdb': countryList, 'iptoasn-asn.mmdb': providerList };

test('country and provider of public addresses', () => {
  const directory = temporary();
  placeLists(directory);
  const find = originsIn(directory);
  assert.deepEqual(find('203.0.113.7'), { country: 'NL', provider: 'Example <b>Hosting</b> B.V.' });
  assert.deepEqual(find('2001:db8::7'), { country: 'DE', provider: undefined });
  assert.deepEqual(find('203.0.113.8'), { country: undefined, provider: 'ONLYHANDLE' });
  for (const other of ['203.0.113.9', '192.168.1.5', 'fe80::1', 'constructor', '443', ''])
    assert.equal(find(other), undefined, other);
});

test('without the lists, nothing is known', () => {
  const directory = temporary();
  assert.equal(originsIn(directory)('203.0.113.7'), undefined);
  placeLists(directory);
  assert.equal(originsIn(directory)('203.0.113.7')?.country, 'NL');
});

test('the origin in the language of the report', () => {
  assert.equal(originText({ country: 'NL', provider: 'X' }, 'de'), 'Niederlande, X');
  assert.equal(originText({ country: 'NL' }, 'en'), 'Netherlands');
  assert.equal(originText({ provider: 'X' }, 'en'), 'X');
});

test('the lists are downloaded once a week, without any address', async (t) => {
  const directory = temporary();
  const { asked, url } = await serverWith(t, both);
  const update = () => updateOrigins(directory, () => {}, url);
  await Promise.all([update(), update()]);
  await update();
  assert.deepEqual(asked, ['user-country.mmdb', 'iptoasn-asn.mmdb']);
  assert.equal(originsIn(directory)('203.0.113.7')?.country, 'NL');

  const old = Date.now() / 1_000 - 8 * 86_400;
  utimesSync(join(directory, 'origins', 'user-country.mmdb'), old, old);
  await update();
  assert.deepEqual(asked.slice(2), ['user-country.mmdb']);
});

test('a failed download keeps the old list', async (t) => {
  const directory = temporary();
  placeLists(directory);
  const old = Date.now() / 1_000 - 8 * 86_400;
  for (const name of Object.keys(both)) utimesSync(join(directory, 'origins', name), old, old);
  const { url } = await serverWith(t, { 'user-country.mmdb': '<html>not a list</html>' });
  const logged: string[] = [];
  await updateOrigins(directory, (message) => logged.push(message), url);
  assert.equal(logged.length, 2);
  assert.match(logged[1]!, /HTTP 404/);
  assert.equal(originsIn(directory)('203.0.113.7')?.country, 'NL');
  assert.deepEqual(readdirSync(join(directory, 'origins')).sort(), Object.keys(both).sort());
});

test('a damaged list is like none', () => {
  const directory = temporary();
  placeLists(directory);
  writeFileSync(join(directory, 'origins', 'user-country.mmdb'), 'broken');
  assert.equal(originsIn(directory)('203.0.113.7')?.country, undefined);
});

test('after a failure it says why, waits, and tries again', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const directory = temporary();
  const files: Record<string, Buffer> = {};
  const { asked, url } = await serverWith(t, files);
  const logged: string[] = [];
  const watch = () => watchOrigins(directory, (message) => logged.push(message), url);
  assert.equal(originsFailure(directory), undefined);
  await watch();
  assert.equal(originsFailure(directory), 'HTTP 404');
  await watch();
  assert.equal(asked.length, 2, 'not again at once');
  t.mock.timers.tick(15 * 60_000);
  await watch();
  assert.equal(asked.length, 4);
  assert.equal(logged.length, 2, 'the same reason only once');

  Object.assign(files, both);
  t.mock.timers.tick(15 * 60_000);
  await watch();
  assert.equal(originsFailure(directory), undefined);
  assert.equal(originsIn(directory)('203.0.113.7')?.country, 'NL');
});

test('the lists of the image are enough, unless there is a newer one', async (t) => {
  const image = temporary();
  placeLists(image);
  process.env.LOGBRIEF_LISTS = join(image, 'origins');
  t.after(() => delete process.env.LOGBRIEF_LISTS);
  const directory = temporary();
  const { asked, url } = await serverWith(t, {});
  await updateOrigins(directory, () => {}, url);
  assert.deepEqual(asked, [], 'they are new enough');
  assert.equal(originsIn(directory)('203.0.113.7')?.country, 'NL');

  const old = Date.now() / 1_000 - 8 * 86_400;
  for (const name of Object.keys(both)) utimesSync(join(image, 'origins', name), old, old);
  await updateOrigins(directory, () => {}, url);
  assert.equal(asked.length, 2);
  assert.equal(originsFailure(directory), undefined);
  assert.equal(originsIn(directory)('203.0.113.7')?.country, 'NL');

  placeLists(directory);
  writeFileSync(
    join(directory, 'origins', 'user-country.mmdb'),
    addressList('country_code', { '203.0.113.7': 'FR' }),
  );
  assert.equal(originsIn(directory)('203.0.113.7')?.country, 'FR');
});
