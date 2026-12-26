import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { createLoki } from '../src/loki.ts';

async function serve(context: TestContext, listener: RequestListener): Promise<string> {
  const server = createServer(listener).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => server.close());
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const source = (url: string) => ({ url, timeout_seconds: 5, max_series: 500 });
const vector = JSON.stringify({
  data: { resultType: 'vector', result: [{ metric: { src: 'a' }, value: [1, '7'] }] },
});

test('reads with GET, the tenant and the login', async (context) => {
  const seen: string[] = [];
  const url = await serve(context, (request, response) => {
    const { pathname, searchParams } = new URL(request.url!, 'http://x');
    seen.push(
      `${request.method} ${pathname} ${searchParams.get('query')} ${searchParams.get('time')}`,
      `${request.headers['x-scope-orgid']} ${request.headers.authorization}`,
    );
    response.end(vector);
  });
  const loki = createLoki({ ...source(url), tenant: 'home' }, { username: 'u', password: 'p' });
  assert.deepEqual(await loki.query('sum(x)', 42), [{ labels: { src: 'a' }, value: 7 }]);
  assert.deepEqual(seen, ['GET /loki/api/v1/query sum(x) 42', 'home Basic dTpw']);
});

test('tries again when Loki is not ready, but not when it refuses', async (context) => {
  let calls = 0;
  let status = 503;
  const url = await serve(context, (_request, response) => {
    calls++;
    response.statusCode = calls === 1 ? status : 200;
    response.end(calls === 1 ? 'not yet' : vector);
  });
  const loki = createLoki(source(url), {}, [1]);
  assert.equal((await loki.query('x', 1)).length, 1);
  assert.equal(calls, 2);

  calls = 0;
  status = 400;
  await assert.rejects(loki.query('x', 1), /refuses the query \(400\): not yet/);
  assert.equal(calls, 1);
});

test('names the setting when there are too many values', async (context) => {
  const url = await serve(context, (_request, response) => {
    response.statusCode = 400;
    response.end('maximum number of series (500) reached for a single query');
  });
  await assert.rejects(createLoki(source(url), {}).query('x', 1), /raise max_query_series/);
});

test('says why Loki cannot be reached', async () => {
  await assert.rejects(
    createLoki(source('http://127.0.0.1:59999'), {}, []).query('x', 1),
    /Loki cannot be reached: .*ECONNREFUSED/,
  );
});
