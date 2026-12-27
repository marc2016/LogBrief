# Report new devices in the home network

Issue: #64

## Why

A device that shows up in the home network for the first time may be a guest, a new purchase or
somebody who should not be there. So far, LogBrief says nothing about it.

## What Changes

- The IPFire example counts the DHCP messages of the firewall and reports a new device at once,
  with name, address, hardware address and network.
- A count can name the fields that tell whether an entry is new (`new_by`), and for how long its
  values are remembered (`remember_days`).
- A query can be kept from Claude (`claude: false`).

## Capabilities

### Modified Capabilities

- `examples`: the IPFire example reports new devices.
- `comparison`: what is new can depend on some of the fields, and be remembered for longer.
- `privacy`: single queries can be kept from Claude.

## Impact

- `src/config.ts`, `src/summary.ts`, `src/compare.ts`, `src/alerts.ts`, `src/run.ts` and
  `examples/ipfire/`. Existing configurations stay as they are until the query is added to them.
