import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { type AddressInfo, createServer as createTcpServer } from 'node:net';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import type { Secrets } from '../src/config.ts';
import { deliver, reportName, shorten } from '../src/delivery.ts';
import type { Report } from '../src/report.ts';
import { temporary } from './helpers.ts';

const report: Report = {
  version: 1,
  created: Date.UTC(2026, 6, 1, 5) / 1_000,
  language: 'de',
  timezone: 'Europe/Berlin',
  window: { start: 0, end: 86_400 },
  status: 'attention',
  headline: 'Grüße vom Router',
  alerts: [],
  baseline: [],
  problems: [],
  sections: [],
};
const none: Secrets = {
  claude: undefined,
  loki: {},
  ntfy: undefined,
  smtp: undefined,
  webhook: undefined,
};

interface Received {
  url: string | undefined;
  authorization: string | undefined;
  body: Record<string, unknown>;
}

async function receive(context: TestContext, ...statuses: number[]) {
  const received: Received[] = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    const { url, headers } = request;
    received.push({ url, authorization: headers.authorization, body: JSON.parse(body) });
    response.statusCode = statuses[received.length - 1] ?? 200;
    response.end('answer about topic geheim');
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => server.close());
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, received };
}

test('ntfy gets title, text and priority', async (context) => {
  const { url, received } = await receive(context);
  const secrets = { ...none, ntfy: { topic: 'geheim', token: 'tk' } };
  assert.deepEqual(await deliver(report, { ntfy: { server: url } }, secrets, []), [
    { channel: 'ntfy' },
  ]);
  assert.deepEqual(received, [
    {
      url: '/',
      authorization: 'Bearer tk',
      body: {
        topic: 'geheim',
        title: 'LogBrief: Bitte ansehen',
        message: 'Grüße vom Router\n',
        priority: 4,
        tags: ['warning'],
      },
    },
  ]);
});

/** Answers in the place of Pushover, whose address is fixed. */
function pushover(context: TestContext, ...statuses: number[]) {
  const sent: { url: unknown; body: Record<string, unknown> }[] = [];
  context.mock.method(globalThis, 'fetch', async (url: unknown, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(init.body as string) });
    const status = statuses[sent.length - 1] ?? 200;
    return new Response('{"errors":["token app-token of user-key is invalid"]}', { status });
  });
  return sent;
}
const withPushover = { ...none, pushover: { token: 'app-token', user: 'user-key' } };

test('Pushover gets title, text and priority', async (context) => {
  const sent = pushover(context);
  assert.deepEqual(await deliver(report, { pushover: {} }, withPushover, []), [
    { channel: 'pushover' },
  ]);
  assert.deepEqual(sent, [
    {
      url: 'https://api.pushover.net/1/messages.json',
      body: {
        token: 'app-token',
        user: 'user-key',
        title: 'LogBrief: Bitte ansehen',
        message: 'Grüße vom Router\n',
        priority: 1,
      },
    },
  ]);
  const long = { ...report, status: 'ok' as const, problems: Array(100).fill('ä'.repeat(50)) };
  await deliver(long, { pushover: {} }, withPushover, []);
  const { message, priority } = sent[1]!.body;
  assert.equal(priority, 0);
  assert.ok((message as string).length <= 1_024 && (message as string).length > 900);
  assert.match(message as string, /gekürzt/);
});

test('Pushover is asked again after a fault, but not after a refusal', async (context) => {
  const sent = pushover(context, 500, 200, 400);
  const send = () => deliver(report, { pushover: {} }, withPushover, [1, 1]);
  assert.deepEqual(await send(), [{ channel: 'pushover' }]);
  assert.equal(sent.length, 2);
  const [refused] = await send();
  assert.equal(sent.length, 3);
  assert.match(refused!.error!, /^answer 400: /);
  assert.doesNotMatch(refused!.error!, /app-token|user-key/);
});

test('tries again, then names the reason without the secret', async (context) => {
  const secrets = { ...none, ntfy: { topic: 'geheim' } };
  const passing = await receive(context, 500);
  assert.deepEqual(await deliver(report, { ntfy: { server: passing.url } }, secrets, [1]), [
    { channel: 'ntfy' },
  ]);
  const failing = await receive(context, 500, 500);
  assert.deepEqual(await deliver(report, { ntfy: { server: failing.url } }, secrets, [1]), [
    { channel: 'ntfy', error: 'answer 500: answer about topic ***' },
  ]);
});

test('one way that fails does not stop the others', async (context) => {
  const { url, received } = await receive(context);
  const directory = join(temporary(), 'reports');
  const delivered = await deliver(
    report,
    { ntfy: { server: 'http://127.0.0.1:59999' }, webhook: {}, file: { directory } },
    { ...none, ntfy: { topic: 't' }, webhook: { url: `${url}/hook` } },
    [],
  );
  assert.match(delivered[0]!.error!, /ECONNREFUSED/);
  assert.deepEqual(delivered.slice(1), [{ channel: 'webhook' }, { channel: 'file' }]);
  assert.equal(received[0]!.url, '/hook');
  assert.equal(received[0]!.body.status, 'attention');
  assert.equal(
    readFileSync(join(directory, '2026-07-01_0700.txt'), 'utf8'),
    'LogBrief: Bitte ansehen\n\nGrüße vom Router\n',
  );
});

test('email goes to all recipients with the headline as subject', async (context) => {
  // Just enough SMTP to take one message.
  const lines: string[] = [];
  const server = createTcpServer((socket) => {
    let inData = false;
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      for (const line of chunk.toString().split('\r\n').filter(Boolean)) {
        lines.push(line);
        if (inData) {
          if (line === '.') {
            inData = false;
            socket.write('250 ok\r\n');
          }
        } else if (line === 'DATA') {
          inData = true;
          socket.write('354 go\r\n');
        } else socket.write(line === 'QUIT' ? '221 bye\r\n' : '250 ok\r\n');
      }
    });
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => server.close());
  const email = {
    host: '127.0.0.1',
    port: (server.address() as AddressInfo).port,
    from: 'logbrief@example.org',
    to: ['a@example.org', 'b@example.org'],
  };
  assert.deepEqual(await deliver(report, { email: { ...email, security: 'none' } }, none, []), [
    { channel: 'email' },
  ]);
  const all = lines.join('\n');
  assert.match(all, /RCPT TO:<a@example\.org>\nRCPT TO:<b@example\.org>/);
  assert.match(all, /Subject: =\?UTF-8\?Q\?LogBrief=3A_Bitte_ansehen/);

  // Without encryption on offer, nothing is sent if encryption is asked for.
  const [refused] = await deliver(
    report,
    { email: { ...email, security: 'starttls' } },
    { ...none, smtp: { username: 'u', password: 'pw' } },
    [],
  );
  assert.ok(refused!.error);
  assert.ok(!lines.some((line) => line.startsWith('AUTH')));
});

test('long texts are cut at a line and say so', () => {
  assert.equal(shorten('kurz', 10, '…'), 'kurz');
  const short = shorten('ä'.repeat(10).concat('\n').repeat(20), 100, '… gekürzt');
  assert.ok(Buffer.byteLength(short) <= 100);
  assert.match(short, /^(ä{10}\n)+… gekürzt$/);
});

test('names reports by local time', () => {
  assert.equal(
    reportName({ ...report, created: Date.UTC(2026, 0, 1, 23) / 1_000 }),
    '2026-01-02_0000',
  );
});
