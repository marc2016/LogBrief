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
- It can be switched off.

## Capabilities

### New Capabilities

- `instant-alerts`: messages about new values during the day.

## Impact

- New: `src/alerts.ts`. Uses the checks during the day from #24.
- Existing configurations with `new: alert` get alerts without a change.
