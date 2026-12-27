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

LogBrief SHALL look addresses up in lists in its data directory and SHALL NOT send them to
anybody for that. It SHALL renew the lists once they are older than a week.

#### Scenario: The first start

- **WHEN** LogBrief starts without the lists
- **THEN** it downloads them ahead of the first report

#### Scenario: No download possible

- **WHEN** the lists cannot be downloaded
- **THEN** the older ones are used, or the report comes without country and provider, and the log names the reason
