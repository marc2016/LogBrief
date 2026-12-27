# address-origin Specification

## Purpose

Telling where public addresses come from, without telling anybody about them.

## Requirements

### Requirement: Country and provider next to addresses

LogBrief SHALL show country and provider, as far as known, next to each public address that is a
value in a report, in a message or on the logs page, unless `origin.enabled` is off.

#### Scenario: A visitor

- **WHEN** a count has a public address from Germany
- **THEN** country and provider stand next to it, in the language of the report

#### Scenario: A device at home

- **WHEN** a value is a private address or no address at all
- **THEN** nothing is added

#### Scenario: An older report

- **WHEN** somebody opens a report from before there was this
- **THEN** its addresses have country and provider as well

### Requirement: Looked up locally

LogBrief SHALL look addresses up in lists of its own and SHALL NOT send them to anybody for that.
The image SHALL contain the lists. LogBrief SHALL renew them once they are older than a week, SHALL
use the newest ones it has, and SHALL try again within the hour if that fails.

#### Scenario: The first start

- **WHEN** the container starts with an empty data directory and without a network
- **THEN** country and provider are known

#### Scenario: No download possible

- **WHEN** the lists are older than a week and cannot be downloaded
- **THEN** the older ones stay in use, and the log names the reason

#### Scenario: No list at all

- **WHEN** there is no list and none can be downloaded
- **THEN** the report comes without country and provider, and the start page and the map say why
