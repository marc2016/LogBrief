# Add an install script with a menu

Issue: #17

## Why

Setting LogBrief up takes many steps by hand: copying files, filling in secrets, adapting the
configuration, building and starting. A mistake shows only later.

## What Changes

- `install.sh` in the main folder asks for everything in a menu and starts LogBrief with Docker
  Compose, either with Loki, Alloy and Grafana for IPFire or alone.
- Run again, it shows a trial report, changes settings, restarts or updates.
- If Docker or Docker Compose is missing on Linux, it offers to install it.

## Capabilities

### New Capabilities

- `installation`: setting up, changing and updating with one script.

## Impact

- New: `install.sh` and `scripts/install.test.sh`, which CI runs.
- The READMEs name the script first and keep the steps by hand.
