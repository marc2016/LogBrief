# Report when LogBrief itself is down

Issue: #82

## Why

If LogBrief or its machine is down, no report comes, and nobody says so. A quiet morning looks the
same as a broken one.

## What Changes

- With `WATCHDOG_URL`, `logbrief serve` opens that address every five minutes as a sign of life. It
  stops while a report that was due could not be sent.
- The new command `logbrief watchdog` runs on another machine from the same image, takes the signs
  and sends a message when they stop and when they are back.
- The address can be set in the web interface under "Monitoring".
- Without `WATCHDOG_URL`, nothing changes.

## Capabilities

### New Capabilities

- `watchdog`: the signs of life, and the messages when they stop.

## Impact

- New: `src/watchdog.ts`, `watchdog/` with a Compose file and instructions.
- Changed: `src/serve.ts`, `src/cli.ts`, `src/config.ts`, `src/settings.ts`, `src/texts.ts`, the
  smoke test and the README.
