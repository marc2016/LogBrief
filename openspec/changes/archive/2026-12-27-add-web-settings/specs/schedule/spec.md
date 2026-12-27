## ADDED Requirements

### Requirement: New settings while running

Settings from the web interface SHALL apply without a restart. A run that is being made SHALL
finish first, and new settings alone SHALL NOT cause a report.

#### Scenario: An earlier time

- **WHEN** at 12:00 the time is changed from 07:00 to 08:00
- **THEN** the next report comes at 08:00 the next day
