# Report failed logins to Nextcloud and by SSH

Issue: #63

## Why

The logs of the proxy show who reached a service, but not who tried to log in. And many attempts
within a short time are worth a message at once, while `new: alert` only knows values that were not
there before.

## What Changes

- A count can have a `burst`: a number of lines within a time. When a value reaches it, a message
  comes within minutes.
- A query can name `private` fields. Claude gets placeholders for their values.
- A new example, `examples/logins/`: the way of the Nextcloud log and of the SSH server into Loki,
  and the queries for both.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `instant-alerts`: messages about bursts.
- `privacy`: private fields.
- `examples`: the example for failed logins.

## Impact

- New: `src/bursts.ts`. It runs with the checks for new values and shares their message.
- Existing configurations stay as they are; both settings are optional.
