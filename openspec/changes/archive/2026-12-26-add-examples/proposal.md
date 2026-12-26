# Add the IPFire and generic examples and the README

Issue: #7

## Why

LogBrief works with any logs, but somebody who has nothing yet needs more than a container:
the way from the syslog of the firewall into Loki has several traps that cost hours.

## What Changes

- `examples/ipfire/`: Loki, Alloy, Grafana with a dashboard, and LogBrief, ready to start.
- `examples/generic/`: a configuration for the logs of a Linux server.
- A README that leads from nothing to the first report and names the limits.
- Values are no longer preceded by the name of their field if the heading already says it.

## Capabilities

### New Capabilities

- `examples`: what the examples have to do.

## Impact

- Documentation and examples; a small change in `src/report.ts`.
