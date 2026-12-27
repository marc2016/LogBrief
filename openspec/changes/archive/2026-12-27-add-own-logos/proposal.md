# Set the logo of a service by its address

Issue: #51

## Why

LogBrief only has the logos of well-known services. Own ones, and those whose licence keeps them
out of LogBrief, have only a letter.

## What Changes

- Each service in the settings can have the address of a logo.
- LogBrief downloads it when it is saved, keeps it and serves it itself, also for the map.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `service-names`: a service can have an own logo.

## Impact

- New `src/logos.ts`; `src/services.ts`, `src/config.ts`, `src/settings.ts`,
  `src/settings-page.ts`, `src/web.ts`, `src/cli.ts`, `src/texts.ts`, the map, the README.
- Up to 1 MB for each logo in the data directory.
