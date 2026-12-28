// Notices when LogBrief itself is down. LogBrief sends signs of life, and a watchdog on another
// machine sends a message when they stop. The watchdog never connects to LogBrief, so it can be
// in a network that must not reach the home network.
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { clean } from './clean.ts';
import { writeWhole } from './compare.ts';
import { type Config, ConfigError, findSecrets, readConfig, type Secrets } from './config.ts';
import { formatters, type Report } from './report.ts';
import { type Language, texts } from './texts.ts';

/** Makes what sends a sign of life. A failure is logged once, until it works again. */
export function createSign(url: string, log: (message: string) => void): () => Promise<void> {
  let failing = false;
  return async () => {
    try {
      const signal = AbortSignal.timeout(10_000);
      const response = await fetch(url, { redirect: 'error', signal });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`answer ${response.status}`);
      if (failing) log('The watchdog can be reached again');
      failing = false;
    } catch (error) {
      const { message, cause } = error as Error;
      const reason = (cause instanceof Error && cause.message) || message;
      if (!failing) log(`The watchdog cannot be reached: ${clean(reason.replaceAll(url, '***'))}`);
      failing = true;
    }
  };
}

export interface WatchdogOptions {
  /** What has to follow the / in the address of a sign of life. */
  token: string;
  /** How long LogBrief may be silent, in seconds. */
  after: number;
  directory: string;
  config: Config;
  secrets: Secrets;
}

/** Reads what the watchdog needs from the environment. It has no config.yaml. */
export function readWatchdog(env: NodeJS.ProcessEnv): WatchdogOptions {
  const get = (name: string) => env[name]?.trim() || undefined;
  const problems: string[] = [];
  const token = get('WATCHDOG_TOKEN') ?? '';
  if (!/^[-_A-Za-z0-9]{16,128}$/.test(token))
    problems.push('WATCHDOG_TOKEN must be 16 to 128 letters, digits, - and _');
  const silence = /^([1-9]\d{0,3})([mh])$/.exec(get('WATCHDOG_AFTER') ?? '1h');
  const after = silence ? Number(silence[1]) * (silence[2] === 'h' ? 3_600 : 60) : 0;
  // While a report is made, no sign comes.
  if (after < 900) problems.push('WATCHDOG_AFTER must be at least 15m, such as 90m or 2h');

  const server = get('NTFY_SERVER');
  const values = {
    'source.url': 'http://localhost', // Never asked.
    'claude.enabled': false,
    'claude.language': get('WATCHDOG_LANGUAGE') ?? 'en',
    'schedule.timezone': get('TZ') ?? 'UTC',
    'delivery.pushover': Boolean(get('PUSHOVER_TOKEN') ?? get('PUSHOVER_USER')),
    'delivery.ntfy': get('NTFY_TOPIC') !== undefined,
    'delivery.webhook': get('WEBHOOK_URL') !== undefined,
    ...(server && { 'delivery.ntfy.server': server }),
  };
  try {
    const { config } = readConfig('{}', values);
    const found = findSecrets(config, env);
    problems.push(...found.problems);
    if (Object.keys(config.delivery).length === 0)
      problems.push(
        'Nothing to send a message with: set PUSHOVER_TOKEN and PUSHOVER_USER, NTFY_TOPIC or WEBHOOK_URL',
      );
    if (problems.length === 0) {
      const directory = get('WATCHDOG_DIRECTORY') ?? '/data';
      return { token, after, directory, config, secrets: found.secrets };
    }
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    problems.push(...error.problems);
  }
  throw new ConfigError(problems);
}

type News = 'met' | 'down' | 'back';

/** The message of a watchdog; `since` is the last sign of life before the silence. */
export function watchdogMessage(
  { language, timezone }: { language: Language; timezone: string },
  news: News,
  created: number,
  since: number,
  heard = true,
): Report {
  const t = texts[language].watchdog;
  const time = formatters({ language, timezone }).time(since);
  const message = {
    met: { headline: t.metHeadline, note: t.met },
    down: { headline: t.downHeadline, note: heard ? t.down(time) : t.never(time) },
    back: { headline: t.backHeadline, note: t.back(time) },
  }[news];
  return {
    version: 1,
    created,
    language,
    timezone,
    window: { start: since, end: created },
    status: news === 'down' ? 'attention' : 'ok',
    ...message,
    alerts: [],
    baseline: [],
    problems: [],
    sections: [],
  };
}

interface State {
  version: 1;
  /** Whether LogBrief has ever been heard, and the user knows. */
  met: boolean;
  /** Since when it has been silent, once the user knows. */
  down?: number | undefined;
}

export interface WatchOptions {
  after: number;
  directory: string;
  language: Language;
  timezone: string;
  /** Tells whether the message arrived. */
  send: (message: Report) => Promise<boolean>;
  log: (message: string) => void;
  /** Seconds since 1970, for the messages. */
  now?: () => number;
  /**
   * Seconds that never jump, for the silence. A Raspberry Pi has no clock of its own and learns
   * the time only after it has started.
   */
  elapsed?: () => number;
}

/** After a message that did not arrive, in seconds. */
const retryAfter = 300;

/** Decides when there is something to tell. */
export class Watch {
  readonly #options: WatchOptions;
  readonly #now: () => number;
  readonly #elapsed: () => number;
  #state: State;
  /** The last sign of life, or the start: the watchdog may have been off itself. */
  #last: { at: number; elapsed: number };
  #heard = false;
  #waitUntil = -Infinity;

  constructor(options: WatchOptions) {
    this.#options = options;
    this.#now = options.now ?? (() => Math.floor(Date.now() / 1_000));
    this.#elapsed = options.elapsed ?? (() => performance.now() / 1_000);
    this.#last = this.#moment();
    this.#state = this.#load();
  }

  /** LogBrief has given a sign of life. */
  sign(): void {
    this.#last = this.#moment();
    this.#heard = true;
  }

  /** To be called regularly. */
  async check(): Promise<void> {
    const elapsed = this.#elapsed();
    if (elapsed < this.#waitUntil) return;
    const { met, down } = this.#state;
    const silent = elapsed - this.#last.elapsed >= this.#options.after;
    const since = this.#last.at;
    let told = true;
    if (silent) {
      if (down === undefined) told = await this.#tell('down', since, { met, down: since });
    } else if (this.#heard) {
      if (down !== undefined) told = await this.#tell('back', down, { met: true });
      else if (!met) told = await this.#tell('met', since, { met: true });
    }
    if (!told) this.#waitUntil = this.#elapsed() + retryAfter;
  }

  async #tell(news: News, since: number, next: Omit<State, 'version'>): Promise<boolean> {
    const { send, log, directory } = this.#options;
    const heard = this.#heard || this.#state.met;
    const message = watchdogMessage(this.#options, news, this.#now(), since, heard);
    log(message.headline);
    if (!(await send(message))) return false;
    this.#state = { version: 1, ...next };
    try {
      writeWhole(join(directory, 'watchdog.json'), JSON.stringify(this.#state));
    } catch (error) {
      log(`The state could not be saved: ${(error as Error).message}`);
    }
    return true;
  }

  #moment = () => ({ at: this.#now(), elapsed: this.#elapsed() });

  #load(): State {
    try {
      const file = join(this.#options.directory, 'watchdog.json');
      const state = JSON.parse(readFileSync(file, 'utf8')) as State;
      if (state.version === 1) return state;
    } catch {
      // Not there yet, or broken: at worst, something is told a second time.
    }
    return { version: 1, met: false };
  }
}

const hash = (text: string) => createHash('sha256').update(text).digest();

/** Takes the signs of life. Everything else gets the same answer, which tells nothing. */
export function createSignServer(token: string, onSign: () => void): Server {
  const expected = hash(`/${token}`);
  const server = createServer((request, response) => {
    const isSign = timingSafeEqual(hash(request.url ?? ''), expected);
    if (isSign) onSign();
    response.writeHead(isSign ? 204 : 404, { connection: 'close' }).end();
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return server;
}

/** Checks every half minute until the signal comes. */
export async function keepWatch(watch: Watch, alive: () => void, stop: AbortSignal): Promise<void> {
  while (!stop.aborted) {
    alive();
    await watch.check();
    await sleep(30_000, undefined, { signal: stop }).catch(() => {});
  }
}
