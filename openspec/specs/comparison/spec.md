# comparison Specification

## Purpose

What counts as new, and which period a run covers.

## Requirements

### Requirement: What is new

LogBrief SHALL mark values that the last run did not have, or that were not seen for the
configured number of days. In the first run nothing SHALL count as new.

#### Scenario: A value that was not there before

- **WHEN** a value appears that the last run did not have
- **THEN** it is marked as new

#### Scenario: Seen some days ago

- **WHEN** seven days are configured and a value was last seen three days ago
- **THEN** it is not marked as new

#### Scenario: A failed query

- **WHEN** a query fails in one run
- **THEN** the next run compares it with the last one that succeeded

### Requirement: No gaps

The period of a run SHALL reach back to the end of the last one if that is longer ago than
the configured period, up to seven days.

#### Scenario: The machine was off for two days

- **WHEN** the last run ended three days ago
- **THEN** the next run covers three days
