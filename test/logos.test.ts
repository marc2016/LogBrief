import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import {
  fetchLogo,
  fileAddress,
  hasLogo,
  logoName,
  pictureType,
  readLogo,
  updateLogos,
} from '../src/logos.ts';
import { servicesIn } from '../src/services.ts';
import { pictures, temporary } from './helpers.ts';

async function site(context: TestContext, answers: Record<string, Buffer | string>) {
  const server = createServer((request, response) => {
    const answer = answers[request.url!];
    response.writeHead(answer === undefined ? 404 : 200, { 'content-type': 'image/png' });
    response.end(answer);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

test('pictures are known by their content', () => {
  assert.equal(pictureType(pictures.png), 'image/png');
  assert.equal(pictureType(Buffer.from(pictures.svg)), 'image/svg+xml');
  assert.equal(pictureType(Buffer.from(`<?xml version="1.0"?>\n${pictures.svg}`)), 'image/svg+xml');
  for (const text of ['', 'text', '<!DOCTYPE html><html><svg></svg></html>', '<!-- --><p>'])
    assert.equal(pictureType(Buffer.from(text)), undefined, text);
});

test('the page of a file on GitHub leads to the file', () => {
  const file = 'https://raw.githubusercontent.com/some/icons/main/svg/my%20tv.svg';
  for (const url of [
    'https://github.com/some/icons/blob/main/svg/my%20tv.svg',
    'https://www.github.com/some/icons/blob/main/svg/my%20tv.svg?raw=true#top',
    'https://github.com/some/icons/raw/main/svg/my%20tv.svg',
    file,
  ])
    assert.equal(fileAddress(url), file, url);
  for (const url of [
    'https://github.com/some.png',
    'https://github.com/some/icons',
    'https://example.org/some/icons/blob/main/tv.svg',
    'https://github.com.example.org/some/icons/blob/main/tv.svg',
  ])
    assert.equal(fileAddress(url), url);
});

test('only pictures of a sensible size are kept', async (context) => {
  const directory = temporary();
  const at = await site(context, {
    '/logo': pictures.png,
    '/page': '<html></html>',
    '/big': Buffer.concat([pictures.png, Buffer.alloc(1_000_000)]),
  });
  await fetchLogo(directory, `${at}/logo`);
  assert.deepEqual(readLogo(directory, logoName(`${at}/logo`)), {
    type: 'image/png',
    content: pictures.png,
  });
  await assert.rejects(fetchLogo(directory, `${at}/page`), { reason: 'noPicture' });
  await assert.rejects(fetchLogo(directory, `${at}/big`), { reason: 'tooBig' });
  await assert.rejects(fetchLogo(directory, `${at}/missing`), /HTTP 404/);
  await assert.rejects(fetchLogo(directory, 'http://127.0.0.1:1/'), /ECONNREFUSED|bad port/);
  assert.equal(readdirSync(join(directory, 'logos')).length, 1);
  assert.equal(readLogo(directory, '../settings.json'), undefined);
});

test('missing logos are fetched, and those that nobody needs are removed', async (context) => {
  const directory = temporary();
  const at = await site(context, { '/one.png': pictures.png, '/two.svg': pictures.svg });
  const lines: string[] = [];
  const update = (...paths: string[]) =>
    updateLogos(
      {
        services: Object.fromEntries(paths.map((path) => [path, { logo: at + path }])),
        storage: { directory, keep_days: 90 },
      },
      (line) => lines.push(line),
    );
  await update('/one.png', '/two.svg', '/three.png');
  assert.ok(hasLogo(directory, `${at}/one.png`) && hasLogo(directory, `${at}/two.svg`));
  assert.equal(lines.length, 1);
  assert.match(lines[0]!, /three\.png could not be loaded: HTTP 404/);
  await update('/two.svg');
  assert.ok(!existsSync(join(directory, 'logos', logoName(`${at}/one.png`))));
  assert.ok(hasLogo(directory, `${at}/two.svg`));
});

test('an own logo goes first as soon as it is there', async (context) => {
  const directory = temporary();
  const logo = `${await site(context, { '/logo.png': pictures.png })}/logo.png`;
  const find = servicesIn(
    {
      'cloud.example.org': { name: 'Nextcloud', logo },
      'grafana.example.org': { logo },
      'tv.example.org': { logo },
    },
    directory,
  );
  assert.deepEqual(find('cloud.example.org'), { name: 'Nextcloud', logo: 'nextcloud.svg' });
  assert.equal(find('tv.example.org'), undefined);
  await fetchLogo(directory, logo);
  const own = logoName(logo);
  assert.deepEqual(find('cloud.example.org'), { name: 'Nextcloud', logo: own });
  assert.deepEqual(find('grafana.example.org'), { name: 'Grafana', logo: own });
  assert.deepEqual(find('tv.example.org'), { name: 'tv.example.org', logo: own });
});
