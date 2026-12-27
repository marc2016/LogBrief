# Add an example for Nginx Proxy Manager

Issue: #38

## Why

The firewall shows that somebody came in, but not which service they reached. The reverse proxy
knows that. It often runs on another machine in a DMZ, which should not get access to Loki.

## What Changes

- An example in `examples/nginx-proxy-manager/`: a collector for the machine with the proxy, a
  receiver for the Alloy next to Loki, and the queries for LogBrief.
- The report tells who reached which service, who was refused and who used a stream.

## Capabilities

### Modified Capabilities

- `examples`: the example for Nginx Proxy Manager.

## Impact

- New files in `examples/nginx-proxy-manager/`, the README and the test of the examples. No change
  to the program. The menu of `install.sh` stays as it is; that is part of #25.
