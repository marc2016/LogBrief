# Send only a short version by Pushover

Issue: #81

## Why

Everything sent by Pushover passes its servers as readable text, and shows on the lock screen. So far
that is the whole report, with addresses, names and what Claude wrote. On the phone, it is enough to
know whether something needs a look.

## What Changes

- Pushover gets the status as a traffic light, how many things there are of each kind, and a link.
- `delivery.pushover.link` is the address of the web interface for that link.
- `delivery.pushover.full: true` sends the whole report as before.
- Both can be set in the web interface.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `delivery`: the short version for Pushover.

## Impact

- New: `src/short.ts`. The other ways of delivery stay as they are.
- **Existing configurations with Pushover send the short version from now on**, without a link until
  `link` is set.
