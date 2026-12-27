# Mark addresses from public blocklists

Issue: #62

## Why

Country and provider say where an address is, but not whether it is known for attacks. An access
that got through from such an address matters more than one that the firewall blocked.

## What Changes

- Public addresses that are on a list of known attackers are marked in reports, in messages, on
  the logs page and on the map.
- The report names in a place of its own which of them got through to a service.
- The list is renewed daily, searched locally and also part of the image.
- Claude learns that a placeholder stands for a listed address, but not the address.

## Capabilities

### New Capabilities

- `blocklist`: which list is used, how it stays new and where matches are shown.

### Modified Capabilities

- `privacy`: what Claude learns of a match.
- `report`: accesses that got through from listed addresses.

## Impact

- New `src/blocklist.ts`, and `src/lists.ts` with the downloading that was in `src/origins.ts`.
- `src/config.ts`, `src/settings.ts`, `src/own.ts`, `src/report.ts`, `src/run.ts`, `src/cli.ts`,
  `src/claude.ts`, `src/connections.ts`, `src/map-page.ts`, `src/map/`, `src/web.ts`,
  `src/texts.ts`, the image, the README.
- About 300 KB downloaded from GitHub each day. No new dependency.
