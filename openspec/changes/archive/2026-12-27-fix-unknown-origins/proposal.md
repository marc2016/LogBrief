# Fix the unknown origin of addresses

Issue: #53

## Why

Country and provider can be missing everywhere, and on the map many connections have an "unknown
origin". There are networks that reach github.com but not the server behind its downloads, so the
lists never arrive. And the map names at most 250 addresses an hour; the rest has no country.

## What Changes

- The image brings the lists. LogBrief still renews them once they are older than a week.
- A failed download is tried again every 15 minutes, and if there is no list at all, the start page
  and the map say why.
- The map names as many addresses as Loki allows. Those beyond the 1,500 most frequent connections
  are added up by country, and what is still left is no longer called an unknown origin.

## Capabilities

### Modified Capabilities

- `address-origin`: lists in the image, retries, and the reason in the web interface.
- `connection-map`: countries of nearly all connections.

## Impact

- `Dockerfile`, `scripts/smoke-test.sh`, `src/origins.ts`, `src/connections.ts`, `src/cli.ts`,
  `src/web.ts`, `src/map-page.ts`, `src/map/`, `src/texts.ts`, the README.
- The image grows by about 20 MB.
- With a low `max_series` the map asks Loki up to 24 times per query, hour by hour.
