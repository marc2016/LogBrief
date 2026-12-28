# Report own devices that behave conspicuously

Issue: #84

## Why

A camera or another smart device can talk to strangers without anybody noticing. The logs of the
firewall can show it, but nobody compares by hand which device talks to which country, or sees that
one of them calls the same server every minute.

## What Changes

- A query can say that its lines are outgoing connections (`outgoing`). LogBrief then learns for
  each device which countries it contacts and which servers it calls at a fixed interval.
- After a week of learning, the daily report has at the top what is new about a device.
- The IPFire example counts the connections from the home network to the internet. IPFire only logs
  them if a firewall rule with logging lets them out, so its README says how to add one.

## Capabilities

### New Capabilities

- `conspicuous-devices`: what stands out about own devices.

### Modified Capabilities

- `examples`: the IPFire example reads outgoing connections.
- `privacy`: what LogBrief adds to such a finding stays with the user.

## Impact

- New: `src/devices.ts`, and `devices.json` in the data directory.
- Loki gets a few more queries during the daily run. Without outgoing connections in the logs, it is
  only the count.
