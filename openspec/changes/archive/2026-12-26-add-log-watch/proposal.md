# Report within the day when logs stop arriving

Issue: #24

## Why

With `source.heartbeat`, the daily run reports that no logs arrive. That is noticed only the
next morning, and not at all if logs stopped at noon, because the period still has lines.

## What Changes

- With the new section `watch`, `logbrief serve` checks every few minutes whether lines for the
  heartbeat still arrive.
- When there were none for a set time, or Loki could not be read for that long, a message is
  sent. Another one follows when lines arrive again.
- While logs are missing, the daily report and the start page of the web interface say so.
- Without `watch`, nothing changes.

## Capabilities

### New Capabilities

- `log-watch`: checks between the daily runs, and the messages about missing logs.

### Modified Capabilities

- `failure-messages`: the daily report names an outage that is still going on.
- `web-interface`: the start page names it as well.

## Impact

- New: `src/watch.ts`.
- Changed: `src/config.ts`, `src/serve.ts`, `src/run.ts`, `src/report.ts`, `src/web.ts`,
  `src/texts.ts`, `src/cli.ts`, the examples and the README.
- The checks during the day are also the base for alerts at once (#20).
