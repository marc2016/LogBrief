## ADDED Requirements

### Requirement: Listed addresses that got through

A report SHALL name in a place of its own the accesses that reached a service from an address on
the blocklist, also if they are not among the most frequent ones. They alone SHALL NOT change the
status, and SHALL NOT be sent before the daily report.

#### Scenario: One visit among thousands

- **WHEN** a listed address reached a service once and is not among the values shown
- **THEN** the report names the address and the service

#### Scenario: Only blocked

- **WHEN** the firewall blocked a listed address
- **THEN** it is marked among the numbers, but not named as one that got through
