# known-entries Specification

## Purpose

Which devices and addresses are left out of the numbers.

## Requirements

### Requirement: Leaving out known entries

LogBrief SHALL leave lines that match all fields of a known entry out of totals and counts,
for all queries that have these fields or only for those named. It SHALL state how many lines
were left out.

#### Scenario: A known network

- **WHEN** a known entry names a network and lines come from it
- **THEN** they are in no total and no count, and their number is stated

#### Scenario: Only one of two fields matches

- **WHEN** a known entry names an address and a port, and a line has the address with another port
- **THEN** the line is counted

#### Scenario: A line without the field

- **WHEN** a line does not have the field that a known entry names
- **THEN** the line is counted
