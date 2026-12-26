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
