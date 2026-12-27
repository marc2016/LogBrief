## ADDED Requirements

### Requirement: Counting over the period

LogBrief SHALL have Loki count the lines of every query, without the known ones, in equal
sections of the period. If only this fails, the report SHALL still be made.

#### Scenario: One day

- **WHEN** a report covers 24 hours
- **THEN** it has 24 counts of one hour each, which add up to the total

#### Scenario: The counts over the period fail

- **WHEN** Loki answers all but the query for the sections
- **THEN** the report has all its numbers and names no problem
