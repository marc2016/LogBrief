# examples Specification

## Purpose

What the examples that come with LogBrief have to do.

## Requirements

### Requirement: The IPFire example

The IPFire example SHALL lead from the syslog of the firewall to the report with one
`docker compose up`, and SHALL report every new opening from the outside at the top.

#### Scenario: A new port forwarding is used

- **WHEN** IPFire logs a connection as `DNAT` and `FORWARDFW` for a target that was not there before
- **THEN** the report has it at the top, counted once

#### Scenario: More addresses than Loki allows by default

- **WHEN** thousands of addresses are blocked on one day
- **THEN** they are counted without an error

### Requirement: Valid examples

All configurations that come with LogBrief SHALL be valid.

#### Scenario: A setting changes

- **WHEN** a change makes an example invalid
- **THEN** the tests fail

### Requirement: The Nginx Proxy Manager example

The example for Nginx Proxy Manager SHALL report which address reached which service, and SHALL
let the machine with the proxy deliver its logs without being able to read any.

#### Scenario: Somebody opens a service

- **WHEN** a request to a service is answered with a status below 400
- **THEN** the report has the service together with the address of the visitor

#### Scenario: A visitor fakes a log line

- **WHEN** the path or the browser name contains text that looks like another address or status
- **THEN** the real address and status are counted

#### Scenario: The proxy is taken over

- **WHEN** the machine with the proxy sends lines with the label of the firewall, or asks for logs
- **THEN** the lines are filed under the proxy, and no logs are handed out
