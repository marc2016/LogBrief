## ADDED Requirements

### Requirement: Runs on request

LogBrief SHALL make a report at once when somebody asks for it, SHALL NOT make two at the same
time, and SHALL keep to the daily time.

#### Scenario: A report in between

- **WHEN** a report is asked for in the afternoon
- **THEN** it is made, saved and sent at once, and the next one comes in the morning as usual

#### Scenario: Asked for twice

- **WHEN** a report is asked for while one is being made or within a minute after its start
- **THEN** no further one is made
