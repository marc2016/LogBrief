# Send an alert at once when something new shows up

Issue: #20

## Why

A new opening at 08:00 is reported only the next morning at 07:00. That is the one thing in
the report that should not wait.

## What Changes

- Between the daily runs, LogBrief looks at the counts set to `new: alert` at short intervals
  and sends a message as soon as a value turns up that the last daily run did not have.
- Each value is sent once. The next daily report lists it as new again, with Claude's rating.
- Claude is not asked for an alert.
- The start page of the web interface shows what was sent since the last report.
- It can be switched off with `watch.alerts: false`.

## Capabilities

### New Capabilities

- `instant-alerts`: messages about new values during the day.

### Modified Capabilities

- `log-watch`: `watch` works without `silence`, then missing logs are not checked.

## Impact

- New: `src/alerts.ts`. It hooks into the checks during the day from #24.
- Existing configurations with `new: alert` get alerts without a change.
