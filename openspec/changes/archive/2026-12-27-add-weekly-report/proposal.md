# Add a weekly report with trends

Issue: #19

## Why

The daily report compares only with the last run. What grows slowly, such as blocked connections
that become more every week or a service with more errors every day, goes unnoticed.

## What Changes

- Once a week, on Monday by default, a second report follows the daily one. It has the lines per
  day of the last seven days next to those of the week before.
- It names queries and values that became clearly more, or that rise from day to day.
- Claude rates it like the daily one, and it is sent the same ways.
- `schedule.weekly` sets the day or turns it off, also in the web interface.
- `logbrief run --weekly` makes it at once.

## Capabilities

### New Capabilities

- `weekly-report`: what it counts, what it calls a trend, and what it contains.

### Modified Capabilities

- `schedule`: the weekly run.
- `web-interface`: how it is shown.

## Impact

- New `src/week.ts`; changes in `src/run.ts`, `src/serve.ts`, `src/schedule.ts`, `src/report.ts`,
  `src/storage.ts`, `src/web.ts`, `src/cli.ts`, settings, texts and the README.
- Once a week Loki counts the last 14 days, one day at a time, and Claude is asked once more.
- What the daily report remembers does not change.
