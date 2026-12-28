# Keep quiet hours for instant alerts

Issue: #83

## Why

Whatever is found between the daily reports rings at once, also at three in the morning. Most of it,
such as a new phone in the network, can wait until somebody is up.

## What Changes

- `watch.quiet` sets quiet hours, from 22:00 to 07:00 unless changed. In them, only what the queries
  under `urgent` find is sent at once.
- What waits is in the daily report. If that is not due soon, one message has it after the quiet
  hours.
- The settings page for monitoring has the hours and a choice of the queries that are urgent.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `instant-alerts`: quiet hours.

## Impact

- Existing installations get the quiet hours with the update; `enabled: false` turns them off.
- Bursts that waited are in the daily report and in what Claude gets for the rating, with the same
  rules for private fields and queries without Claude.
