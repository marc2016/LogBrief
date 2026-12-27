# blocklist Specification

## Purpose

Marking public addresses that are known for attacks, without telling anybody about them.

## Requirements

### Requirement: Listed addresses are marked

LogBrief SHALL mark each public address that is on the list of known attackers, wherever it is a
value in a report, in a message, on the logs page or on the map, unless `blocklist.enabled` is
off. Addresses of the own connection SHALL NOT be marked.

#### Scenario: A known attacker

- **WHEN** a count has an address that is on the list
- **THEN** the report says next to it that it is on a blocklist

#### Scenario: Country and provider switched off

- **WHEN** `origin.enabled` is off and `blocklist.enabled` is on
- **THEN** the address is still marked

#### Scenario: The own address

- **WHEN** the address of the own connection is on the list
- **THEN** it is shown as the own address only

### Requirement: Searched locally

LogBrief SHALL compare addresses with a list of its own and SHALL NOT send them to anybody for
that. The image SHALL contain the list. LogBrief SHALL renew it once it is older than a day, and
SHALL try again within the hour if that fails.

#### Scenario: Without a network

- **WHEN** the container starts with an empty data directory and without a network
- **THEN** listed addresses are marked with the list of the image

#### Scenario: Something else than a list

- **WHEN** the download is a web page or empty
- **THEN** the list from before stays in use, and the log names the reason

### Requirement: No old accusations

LogBrief SHALL NOT use a list that is older than 14 days.

#### Scenario: Downloads blocked for weeks

- **WHEN** the newest list is older than 14 days and cannot be renewed
- **THEN** no address is marked, and the start page says why
