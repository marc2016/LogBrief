// Notices between the daily runs that logs stopped arriving, and that they are back.
import { outageMessage } from './report.ts';
import { messageOf, type RunOptions, send } from './run.ts';
import { loadOutage, saveOutage } from './storage.ts';
import { countLines } from './summary.ts';

export type WatchOptions = Omit<RunOptions, 'now' | 'dryRun' | 'claudeCommand'>;

/**
 * Makes the check that is to be called regularly with the time in seconds. It tells whether
 * Loki can be read and has recent lines.
 */
export function createLogWatch(options: WatchOptions): (now: number) => Promise<boolean> {
  const { config, loki, log } = options;
  const { heartbeat } = config.source;
  const { directory } = config.storage;
  const { silence } = config.watch;
  if (silence === undefined || !heartbeat) return async () => true;

  let outage = loadOutage(directory);
  let lastCheck = -Infinity;
  /** Since when the checks have been running without a longer pause. */
  let watchedSince = 0;
  let failingSince: number | undefined;

  function remember(next: typeof outage): void {
    outage = next;
    try {
      saveOutage(directory, next);
    } catch (error) {
      log(`The outage could not be saved: ${messageOf(error)}`);
    }
  }

  return async (now) => {
    // Nothing arrives while the machine is off or asleep; that is no outage.
    if (now - lastCheck >= silence) {
      watchedSince = now;
      failingSince = undefined;
    }
    lastCheck = now;

    let lines = 0;
    let failure: string | undefined;
    try {
      lines = await countLines(loki, heartbeat, { start: now - silence, end: now });
      failingSince = undefined;
    } catch (error) {
      failure = messageOf(error);
      if (failingSince === undefined) log(`Check of the logs: ${failure}`);
      failingSince ??= now;
    }

    if (lines > 0) {
      if (outage) {
        log('Logs arrive again');
        if (await send(options, outageMessage(config, now, outage, { back: true })))
          remember(undefined);
      }
      return true;
    }
    if (!outage && now - (failingSince ?? watchedSince) >= silence) {
      const found = { since: failingSince ?? now - silence };
      log('No logs arrive');
      // What nobody has been told yet is tried again at the next check.
      if (await send(options, outageMessage(config, now, found, { back: false, failure })))
        remember(found);
    }
    return false;
  };
}
