// Reads from Loki. There is no way to write: only GET requests to the query addresses.
import { setTimeout as sleep } from 'node:timers/promises';
import { clean } from './clean.ts';
import type { Config, Secrets } from './config.ts';

export class LokiError extends Error {
  readonly unreachable: boolean;

  constructor(message: string, unreachable = false) {
    super(message);
    this.name = 'LokiError';
    this.unreachable = unreachable;
  }
}

export interface Sample {
  labels: Record<string, string>;
  value: number;
}

export interface Loki {
  /** Runs a metric query at one point in time, given in seconds. */
  query(logql: string, time: number): Promise<Sample[]>;
}

const waits = [2_000, 10_000];

export function createLoki(
  source: Config['source'],
  secrets: Secrets['loki'],
  retryWaits: readonly number[] = waits,
): Loki {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (source.tenant) headers['x-scope-orgid'] = source.tenant;
  if (secrets.token) headers.authorization = `Bearer ${secrets.token}`;
  else if (secrets.username) {
    const login = Buffer.from(`${secrets.username}:${secrets.password}`).toString('base64');
    headers.authorization = `Basic ${login}`;
  }

  async function once(url: string): Promise<unknown> {
    let status: number;
    let body: string;
    try {
      const response = await fetch(url, {
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(source.timeout_seconds * 1_000),
      });
      status = response.status;
      body = await response.text();
    } catch (error) {
      const { name, message, cause } = error as Error;
      const reason =
        name === 'TimeoutError'
          ? `no answer within ${source.timeout_seconds} seconds`
          : cause instanceof Error
            ? cause.message || ((cause as NodeJS.ErrnoException).code ?? message)
            : message;
      throw new LokiError(`Loki cannot be reached: ${clean(reason)}`, true);
    }
    if (/maximum (number )?of series/.test(body) && status >= 400) {
      throw new LokiError(
        'Loki refuses the query because of too many different values; ' +
          'raise max_query_series under limits_config in Loki',
      );
    }
    if (status === 429 || status >= 500) {
      throw new LokiError(`Loki answers with an error (${status}): ${clean(body)}`, true);
    }
    if (status !== 200) throw new LokiError(`Loki refuses the query (${status}): ${clean(body)}`);
    try {
      return JSON.parse(body);
    } catch {
      throw new LokiError('Loki does not answer with JSON; is source.url right?');
    }
  }

  async function get(path: string, parameters: Record<string, string>): Promise<unknown> {
    const url = `${source.url}${path}?${new URLSearchParams(parameters)}`;
    for (const wait of retryWaits) {
      try {
        return await once(url);
      } catch (error) {
        if (!(error instanceof LokiError && error.unreachable)) throw error;
        await sleep(wait);
      }
    }
    return once(url);
  }

  return {
    async query(logql, time) {
      const answer = (await get('/loki/api/v1/query', { query: logql, time: String(time) })) as {
        data?: {
          resultType?: string;
          result?: { metric: Record<string, string>; value: [number, string] }[];
        };
      };
      if (answer.data?.resultType !== 'vector' || !Array.isArray(answer.data.result))
        throw new LokiError('Loki does not answer with counts; logql must be a plain log query');
      return answer.data.result.map(({ metric, value }) => ({
        labels: metric,
        value: Number(value[1]),
      }));
    },
  };
}
