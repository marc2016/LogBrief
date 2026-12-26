## ADDED Requirements

### Requirement: The daily report names an ongoing outage

While a reported outage of the logs goes on, the daily report SHALL name it and SHALL NOT have
the status "all fine".

#### Scenario: Logs stopped at noon the day before

- **WHEN** the period has lines, but none have arrived since noon
- **THEN** the report has the numbers and says since when no logs arrive
