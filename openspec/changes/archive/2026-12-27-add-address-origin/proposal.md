# Show country and provider next to public addresses

Issue: #22

## Why

An unknown address in the report or the logs says nothing. Its country and provider tell at a
glance who connects from where: the own phone, a scanner or somebody else.

## What Changes

- Country and provider stand next to every public address in the report, in messages and on the
  pages of the web interface.
- They come from two public lists that LogBrief downloads once a week and searches itself.
- Claude does not get them unless that is switched on.

## Capabilities

### New Capabilities

- `address-origin`: where country and provider come from and where they are shown.

### Modified Capabilities

- `privacy`: country and provider are kept from Claude by default.

## Impact

- New `src/origins.ts`; `src/config.ts`, `src/settings.ts`, `src/report.ts`, `src/run.ts`,
  `src/alerts.ts`, `src/claude.ts`, `src/cli.ts`, `src/web.ts`, `src/texts.ts`, the README.
- New dependency `mmdb-lib` (MIT, no dependencies of its own) to read the lists.
- About 20 MB in the data directory, and as much downloaded from GitHub each week.
