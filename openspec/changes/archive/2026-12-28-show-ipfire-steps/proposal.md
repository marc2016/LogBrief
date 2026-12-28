# Show the steps in IPFire for what stands out

Issue: #85

## Why

A report says what stands out, and Claude suggests one step. Where in IPFire to look, and which rule
to change, is left to the reader, who usually reads it on the phone in the morning.

## What Changes

- A query can name instructions with `steps`. The report shows them with what is new in it, with the
  address and port to look for.
- Claude can choose these instructions for a finding, but not write or change them.
- The IPFire example uses them for openings, access to the firewall, blocked own devices, alerts of
  the intrusion prevention system and new devices.
- LogBrief still changes nothing in IPFire.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `report`: instructions for what stands out.
- `claude-rating`: choosing instructions for a finding.
- `web-interface`: showing them.
- `examples`: instructions in the IPFire example.

## Impact

- New: `src/steps.ts` with the texts in German and English.
- Unchanged copies of the template queries get them with the update; changed ones need `steps`.
