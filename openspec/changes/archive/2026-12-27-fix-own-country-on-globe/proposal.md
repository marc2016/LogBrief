# Fix misleading lines around the own home on the globe

Issue: #55

## Why

The globe draws connections from the own country as lines from all sides that grow with the zoom.
Closer up they seem to come from neighbouring countries. Connections from the home network or of
unknown origin are missing without a word at the place where people look for them.

## What Changes

- Connections from the own country are dots that come in from close by, without a line, at the
  same distance at every zoom. Those from the home network circle around the home.
- Below the home stand the numbers of the home network and of the own country, and in the corner
  the number of those without a place on the globe. Each can be picked like a country.

## Capabilities

### Modified Capabilities

- `connection-map`: what the globe shows without a place or a way.

## Impact

- `src/map/globe.js` and `src/texts.ts`.
