// Public lists that are kept in the data directory and renewed from time to time, so that
// nobody is told which addresses are looked up in them.
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

type Log = (message: string) => void;

/** A report should not wait for longer. */
const timeout = 120_000;
const largest = 100_000_000;
const retryAfter = 15 * 60_000;

function modified(path: string): number | undefined {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return undefined;
  }
}

interface ListOptions<T> {
  /** Within the data directory. */
  folder: string;
  file: string;
  url: string;
  /** For the log, such as "the countries". */
  about: string;
  /** In milliseconds. */
  refreshAfter: number;
  /** Throws if the content is something else than such a list. */
  read: (content: Buffer) => T;
}

export class PublicList<T> {
  readonly #options: ListOptions<T>;
  readonly #running = new Map<string, Promise<void>>();
  /** Why the last download failed, by path. */
  readonly #failed = new Map<string, { time: number; reason: string }>();
  readonly #opened = new Map<string, { time: number; content: T | undefined }>();

  constructor(options: ListOptions<T>) {
    this.#options = options;
  }

  #pathIn(directory: string): string {
    return join(directory, this.#options.folder, this.#options.file);
  }

  /** Gets the list if it is missing or too old. If that fails, the one from before stays. */
  update(directory: string, log: Log, url = this.#options.url): Promise<void> {
    let current = this.#running.get(directory);
    if (!current) {
      current = this.#download(directory, log, url).finally(() => this.#running.delete(directory));
      this.#running.set(directory, current);
    }
    return current;
  }

  /** The same between the reports: after a failure, it waits a little before it tries again. */
  async watch(directory: string, log: Log, url = this.#options.url): Promise<void> {
    const last = this.#failed.get(this.#pathIn(directory))?.time ?? 0;
    if (Date.now() - last >= retryAfter) await this.update(directory, log, url);
  }

  async #download(directory: string, log: Log, url: string): Promise<void> {
    const { file, about, refreshAfter, read } = this.#options;
    if (Date.now() - (this.newest(directory)?.time ?? 0) < refreshAfter) return;
    const path = this.#pathIn(directory);
    const work = `${path}.${process.pid}`;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (Number(response.headers.get('content-length')) > largest) throw new Error('too big');
      const content = Buffer.from(await response.arrayBuffer());
      read(content);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(work, content);
      renameSync(work, path);
      this.#failed.delete(path);
      log(`Updated the list for ${about}`);
    } catch (error) {
      rmSync(work, { force: true });
      const { message, cause } = error as Error;
      const reason = cause instanceof Error ? `${message}: ${cause.message}` : message;
      // It is tried again and again, but said only once.
      if (this.#failed.get(path)?.reason !== reason)
        log(`${file}, the list for ${about}, could not be downloaded: ${reason}`);
      this.#failed.set(path, { time: Date.now(), reason });
    }
  }

  /** Why the last download failed, if it did. */
  failure(directory: string): string | undefined {
    return this.#failed.get(this.#pathIn(directory))?.reason;
  }

  /** The list at a path; undefined if there is none or it cannot be read. */
  #open(path: string): { time: number; content: T } | undefined {
    const time = modified(path);
    if (time === undefined) return undefined;
    let one = this.#opened.get(path);
    if (one?.time !== time) {
      let content: T | undefined;
      try {
        content = this.#options.read(readFileSync(path));
      } catch {
        // The next update replaces it.
      }
      one = { time, content };
      this.#opened.set(path, one);
    }
    return one.content && { time, content: one.content };
  }

  /**
   * The newer one of the downloaded list and the one of the image, which brings lists for
   * networks from which GitHub is out of reach. The time is in milliseconds since 1970.
   */
  newest(directory: string): { time: number; content: T } | undefined {
    const own = this.#open(this.#pathIn(directory));
    const shipped = this.#open(join(process.env.LOGBRIEF_LISTS ?? '', this.#options.file));
    return own && shipped ? (own.time >= shipped.time ? own : shipped) : (own ?? shipped);
  }
}
