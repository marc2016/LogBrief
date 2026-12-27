# Show everything about one address on its own page

Issue: #61

## Why

When an address stands out, its story is spread over several queries: what it reached, what the
firewall blocked, what the intrusion prevention said. Today each query has to be searched by hand.

## What Changes

- Each IP address in reports and on the logs page leads to a page about it. On the map, a link
  appears once an address is picked.
- The page has country and provider, the first and last line, and for each query that found the
  address its total, a graph and the counts of the report for this address only.
- It looks back 7 days, or 24 hours or 30 days if somebody chooses so.
- Own devices have such a page as well.

## Capabilities

### New Capabilities

- `address-page`: the page and where its numbers come from.

### Modified Capabilities

- `connection-map`: a picked address leads to its page.

## Impact

- `src/address.ts`, `src/web.ts`, `src/loki.ts`, `src/summary.ts`, `src/map-page.ts`,
  `src/map/page.js`, `src/ui.ts`, `src/texts.ts` and the README.
- Queries to Loki only when somebody opens such a page.
- Reports, messages and what Claude gets to see stay as they are.
