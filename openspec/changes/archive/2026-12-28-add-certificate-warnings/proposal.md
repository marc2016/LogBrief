# Warn before certificates expire

Issue: #80

## Why

Certificates are renewed by themselves, so nobody notices when that fails, until browsers refuse
the service. The report comes every morning anyway and can say so two weeks earlier.

## What Changes

- With each daily report LogBrief looks at the certificates of the own web services and names
  those that expire soon or have expired.
- It finds the services in the logs of the reverse proxy. Others can be added.
- The settings show which certificates were checked and until when they are valid.

## Capabilities

### New Capabilities

- `certificates`: which certificates are checked, how, and when LogBrief warns.

### Modified Capabilities

- `report`: the warnings, and their effect on status and headline.

## Impact

- New `src/certificates.ts`; `src/config.ts`, `src/settings.ts`, `src/settings-page.ts`,
  `src/run.ts`, `src/report.ts`, `src/web.ts`, `src/services.ts`, `src/texts.ts`, the README.
- Connections to the own web services, once a day. No new dependency.
