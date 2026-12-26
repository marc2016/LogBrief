# Send the report by ntfy, email, webhook or to a file

Issue: #5

## Why

The report should come to the person, not the other way round.

## What Changes

- Delivery by ntfy (default), email, webhook and file, any number of them at once.
- Failed attempts are repeated, and one failing way does not stop the others.

## Capabilities

### New Capabilities

- `delivery`: sending a finished report.

## Impact

- New: `src/delivery.ts`. Dependency: `nodemailer`.
