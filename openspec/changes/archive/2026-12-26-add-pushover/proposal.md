# Deliver by Pushover and make delivery optional

Issue: #30

## Why

Reports should come by Pushover instead of ntfy. Whoever only wants the web interface could not
start LogBrief at all, because it insisted on `NTFY_TOPIC`.

## What Changes

- New way of delivery `pushover`, with `PUSHOVER_TOKEN` and `PUSHOVER_USER` in `.env`.
- Every way of delivery is optional. **BREAKING**: without `delivery` nothing is sent; before, it
  was ntfy.
- The examples name no way by default, so they start without any delivery secrets.
- `install.sh` offers Pushover and "not at all".

## Capabilities

### Modified Capabilities

- `delivery`: Pushover, and no delivery at all.
- `configuration`: no default delivery, and the user key as a secret.
- `installation`: the new choices.

## Impact

- `src/config.ts`, `src/delivery.ts`, `src/run.ts`, `src/cli.ts`, `install.sh`, the examples and
  the READMEs.
