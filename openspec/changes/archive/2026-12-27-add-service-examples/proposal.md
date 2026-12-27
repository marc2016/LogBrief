# Add examples for Pi-hole and Home Assistant

Issue: #25

## Why

Besides IPFire, LogBrief is useful only for those who write LogQL and regular expressions. For the
reverse proxy there is an example since #38; Pi-hole and Home Assistant have none, and the menu of
`install.sh` offers only IPFire and an example to adapt.

## What Changes

- Examples in `examples/pi-hole/` and `examples/home-assistant/`: a collector, a receiver for the
  Alloy next to Loki, queries and known entries.
- `install.sh` offers all examples for a Loki that already runs.

## Capabilities

### Modified Capabilities

- `examples`: the examples for Pi-hole and Home Assistant.
- `installation`: choosing an example.

## Impact

- New files in `examples/`, `install.sh`, the README and tests. No change to the program.
