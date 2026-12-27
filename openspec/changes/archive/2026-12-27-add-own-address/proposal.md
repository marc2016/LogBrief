# Mark the own public address

Issue: #43

## Why

Devices at home that open a service by its public name turn up in the logs with the public
address of the own connection. It looks like a stranger, and often like the busiest one.

## What Changes

- LogBrief finds out the own public IPv4 address and marks it in the report, in messages and in
  the web interface.
- It remembers earlier addresses, because the provider may change them.
- Further addresses and networks can be listed, such as the own IPv6 network.
- Claude is told which placeholder is the own address.

## Capabilities

### New Capabilities

- `own-address`: how the own address is found out and where it is marked.

## Impact

- New `src/own.ts`; `src/config.ts`, `src/settings.ts`, `src/report.ts`, `src/run.ts`,
  `src/alerts.ts`, `src/claude.ts`, `src/cli.ts`, `src/web.ts`, `src/texts.ts`, the README.
- A request to `api.ipify.org` once an hour and with each report, which can be switched off.
