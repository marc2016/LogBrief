# Report alerts of the IPFire intrusion prevention system

Issue: #47

## Why

Since Core Update 198, IPFire sends the alerts of its intrusion prevention system along with its
syslog. The example does not count them, so nobody gets to see them in the report.

## What Changes

- Two queries in the IPFire example: what was detected from the outside, and own devices that
  stand out. The second one is reported at once.
- The README says how to switch it on and how to read it.

## Capabilities

### Modified Capabilities

- `examples`: the IPFire example reports alerts of the intrusion prevention system.

## Impact

- `examples/ipfire/` and the test of the examples. No change to the program. Existing
  configurations stay as they are until the queries are added to them.
