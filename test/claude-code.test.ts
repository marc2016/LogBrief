import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { type Download, install } from '../src/claude-code.ts';

/** A server with a package like the one from npm, and an empty data directory. */
async function setUp(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'logbrief-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(join(directory, 'package'));
  writeFileSync(join(directory, 'package', 'claude'), '#!/bin/sh\necho hello\n', { mode: 0o755 });
  writeFileSync(join(directory, 'package', 'README.md'), 'not needed');
  execFileSync('tar', ['-czf', join(directory, 'p.tgz'), '-C', directory, 'package']);
  const archive = readFileSync(join(directory, 'p.tgz'));

  let requests = 0;
  const server = createServer((_request, response) => {
    requests++;
    response.end(archive);
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const download: Download = {
    version: '1.0.0',
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/p.tgz`,
    sha512: createHash('sha512').update(archive).digest('base64'),
  };
  const data = join(directory, 'data');
  return { data, download, requests: () => requests };
}

test('Claude Code is downloaded once and replaces an older version', async (t) => {
  const { data, download, requests } = await setUp(t);
  mkdirSync(join(data, 'claude-code', '0.9.0'), { recursive: true });
  const program = await install(data, download, () => {});
  assert.equal(execFileSync(program, { encoding: 'utf8' }), 'hello\n');
  assert.equal(await install(data, download, () => {}), program);
  assert.equal(requests(), 1);
  assert.deepEqual(readdirSync(join(data, 'claude-code')), ['1.0.0']);
  assert.deepEqual(readdirSync(join(data, 'claude-code', '1.0.0')), ['claude']);
});

test('another file than the expected one is not used', async (t) => {
  const { data, download } = await setUp(t);
  await assert.rejects(
    install(data, { ...download, sha512: 'other' }, () => {}),
    /not the expected one/,
  );
  assert.deepEqual(readdirSync(join(data, 'claude-code')), []);
});
