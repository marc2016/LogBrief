#!/usr/bin/env node
import { parseArgs } from 'node:util';
import packageJson from '../package.json' with { type: 'json' };
import { createAlertWatch } from './alerts.ts';
import { claudeCode } from './claude-code.ts';
import { type Config, ConfigError } from './config.ts';
import { channelsOf } from './delivery.ts';
import { createLoki } from './loki.ts';
import { updateLogos } from './logos.ts';
import { updateOrigins, watchOrigins } from './origins.ts';
import { watchOwnAddress } from './own.ts';
import { renderText, reportTitle } from './report.ts';
import { reportFailure, type RunOptions, runOnce, type RunResult } from './run.ts';
import { idle, isAlive, Runs, serve } from './serve.ts';
import { Settings } from './settings.ts';
import { createLogWatch } from './watch.ts';
import { createHandler, startWeb } from './web.ts';
import { runWeek } from './week.ts';

const usage = `Usage: logbrief <command> [options]

Commands:
  serve      Stay running and report at the configured time
  run        Make and send a report now
  check      Check the configuration and the secrets, then stop
  health     Tell whether serve is running well, for the health check of the container

Options:
  -c, --config <file>  Configuration (default: LOGBRIEF_CONFIG or config.yaml)
      --dry-run        With run: show the report, but send and save nothing
      --weekly         With run: make the weekly report instead of the daily one
  -h, --help           Show this help
  -v, --version        Show the version
`;

const log = (message: string) => console.log(`${new Date().toISOString()} ${message}`);
const now = () => Math.floor(Date.now() / 1_000);

/** A run that reports even its own unexpected failure. */
async function run(options: RunOptions, weekly = false): Promise<RunResult> {
  try {
    return await (weekly ? runWeek(options) : runOnce(options));
  } catch (error) {
    log(`The run failed: ${(error as Error).stack}`);
    return reportFailure(options, error, weekly ? 'week' : undefined);
  }
}

function deliveryOf({ delivery, web }: Config): string {
  const channels = channelsOf(delivery);
  return channels.length > 0
    ? `Reports are sent by ${channels.join(', ')}`
    : `Reports are not sent, only kept${web ? ' and shown in the web interface' : ''}`;
}

const optionsOf = ({ config, secrets }: Settings) => ({
  config,
  secrets,
  loki: createLoki(config.source, secrets.loki),
  log,
});

/** Shows the web interface and makes the reports, always with the newest settings. */
async function stayRunning(settings: Settings): Promise<void> {
  const stop = new AbortController();
  for (const signal of ['SIGTERM', 'SIGINT'] as const)
    process.once(signal, () => {
      log('Stopping');
      stop.abort();
      process.exit(0); // Also in the middle of a run; the next one makes up for it.
    });
  const runs = new Runs();
  let changed = new AbortController();
  // Without repetition: somebody is waiting for the page, or the next check comes soon.
  const impatient = () => createLoki(settings.config.source, settings.secrets.loki, []);

  const { web } = settings.config;
  if (web) {
    const handler = () => createHandler({ settings, loki: impatient(), runs });
    let current = handler();
    settings.onChange = () => {
      log('New settings from the web interface');
      current = handler();
      changed.abort();
    };
    await startWeb((request, response) => current(request, response), web.port);
    log(`Web interface on port ${web.port}${settings.secrets.web ? '' : ', without a password'}`);
  }

  for (let makeUp = true; !stop.signal.aborted; makeUp = false) {
    changed = new AbortController();
    if (web) void updateLogos(settings.config, log);
    const signal = AbortSignal.any([stop.signal, changed.signal]);
    if (settings.problems.length > 0) {
      log(`No reports until this is set in the web interface: ${settings.problems.join('; ')}`);
      await idle(signal);
      continue;
    }
    const options = optionsOf(settings);
    const { config, secrets } = options;
    log(deliveryOf(config));
    // Ahead of the first report. If it fails, the next run tries again and reports it.
    if (config.claude.enabled && secrets.claude)
      claudeCode(config.storage.directory, log).catch((error: Error) => log(error.message));
    if (config.origin.enabled) void updateOrigins(config.storage.directory, log);
    void watchOwnAddress(config, now(), log);
    const watched = { ...options, loki: impatient() };
    const watchLogs = createLogWatch(watched);
    const watchAlerts = createAlertWatch(watched);
    await serve({
      config,
      runs,
      log,
      signal,
      makeUp,
      run: (at) => run({ ...options, now: at }),
      runWeek: (at) => run({ ...options, now: at }, true),
      check: async (at) => {
        if (config.origin.enabled) void watchOrigins(config.storage.directory, log);
        await watchOwnAddress(config, at, log);
        // Without logs there is nothing new to find, and the message about that is enough.
        if (await watchLogs(at)) await watchAlerts(at);
      },
    });
  }
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string', short: 'c' },
      'dry-run': { type: 'boolean', default: false },
      weekly: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) {
    console.log(packageJson.version);
    return 0;
  }
  const command = positionals[0] ?? '';
  if (
    values.help ||
    positionals.length !== 1 ||
    !['serve', 'run', 'check', 'health'].includes(command)
  ) {
    (values.help ? console.log : console.error)(usage);
    return values.help ? 0 : 2;
  }
  if (command === 'health') return isAlive() ? 0 : 1;

  const path = values.config ?? process.env.LOGBRIEF_CONFIG ?? 'config.yaml';
  const settings = new Settings(path, process.env);
  // With the web interface, missing secrets can still be entered there.
  const canWait = command === 'serve' && settings.config.web && settings.secrets.web;
  if (settings.problems.length > 0 && !canWait) throw new ConfigError([...settings.problems]);
  const { changed } = settings;
  const origin = changed.length > 0 && `Set in the web interface: ${changed.join(', ')}`;
  if (command === 'check') {
    const { config } = settings;
    console.log(`${path} is fine: ${config.queries.map((query) => query.name).join(', ')}`);
    if (origin) console.log(origin);
    console.log(deliveryOf(config));
    return 0;
  }
  if (command === 'run') {
    const dryRun = values['dry-run'];
    const { report, arrived } = await run(
      { ...optionsOf(settings), now: now(), dryRun },
      values.weekly,
    );
    if (dryRun) console.log(`${reportTitle(report)}\n\n${renderText(report)}`);
    return report.status === 'failed' || !(arrived || dryRun) ? 1 : 0;
  }
  log(`LogBrief ${packageJson.version}`);
  if (origin) log(origin);
  await stayRunning(settings);
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error('The configuration has problems:');
    for (const problem of error.problems) console.error(`- ${problem}`);
  } else {
    console.error((error as Error).message);
  }
  process.exitCode = 2;
}
