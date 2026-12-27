# own-address Specification

## Purpose

Telling the own connection from strangers in the logs.

## Requirements

### Requirement: Marking the own address

LogBrief SHALL mark each own address that is a value in a report, in a message or on the logs page,
instead of its country and provider. Own addresses are those found out and those in `own.addresses`.

#### Scenario: A device at home uses the public name

- **WHEN** a count has the public address of the own connection
- **THEN** "own address" stands next to it, in the language of the report

#### Scenario: The rating

- **WHEN** Claude rates a summary with the own address in it
- **THEN** it is told that this is the own one, and the address is replaced as set

### Requirement: Finding out the own address

Unless `own.detect` is off, LogBrief SHALL ask an online service for the public IPv4 address at
the start, once an hour and with each report, and SHALL send it nothing from the logs.

#### Scenario: A new address

- **WHEN** the provider has changed the address
- **THEN** the new one is marked, and the earlier one still is in logs that began while it was in use

#### Scenario: No answer

- **WHEN** the service cannot be reached or does not answer with a public address
- **THEN** the known addresses stay in use, the report is made, and the log names the reason

#### Scenario: Switched off

- **WHEN** `own.detect` is off
- **THEN** nobody is asked, and only the addresses in `own.addresses` are marked
