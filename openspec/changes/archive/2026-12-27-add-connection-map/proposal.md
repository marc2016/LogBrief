# Show connections on an interactive map

Issue: #49

## Why

The report lists who reached which service as a table. It does not show at a glance where
connections come from, what the firewall stops, or that one address tries many services.

## What Changes

- A new page, "Map", shows the connections of the last 24 hours in three views: a globe, a flow
  from the origins through the firewall to the services, and a net of single addresses.
- A timeline picks or plays single hours, filters hide kinds of connections, and a table below
  has the same numbers.
- The queries of the examples for Nginx Proxy Manager and IPFire work by themselves. Others say
  with `connections` what their fields mean.
- **This page has scripts.** All others stay without.

## Capabilities

### New Capabilities

- `connection-map`: the map and where its numbers come from.

### Modified Capabilities

- `web-interface`: scripts are allowed on the map, under a strict policy.

## Impact

- `src/connections.ts`, `src/map-page.ts`, `src/map/`, `src/config.ts`, `src/loki.ts`,
  `src/web.ts`, `src/ui.ts`, `src/texts.ts` and the README.
- d3 (ISC) and outlines of countries (Natural Earth, public domain) are part of LogBrief.
- Two queries to Loki per configured query when somebody opens the map, at most once a minute.
- Reports, messages and what Claude gets to see stay as they are.
