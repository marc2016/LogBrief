# address-page Specification

## Purpose

Showing everything about one address in one place.

## Requirements

### Requirement: One page for each address

The web interface SHALL have a page for each IP address that is the value of a field. It SHALL show
country and provider as far as known, the first and last line, and for each query with lines of this
address their number, when they came and the counts of the report for this address only. Addresses in
reports and on the logs page SHALL lead there.

#### Scenario: A stranger

- **WHEN** somebody opens the page of an address that reached a service and was blocked elsewhere
- **THEN** both queries are shown with their numbers, and the service with its name

#### Scenario: An own device

- **WHEN** somebody opens the page of a private address, also of a known device
- **THEN** it shows its lines in the same way

#### Scenario: No address

- **WHEN** the address of the page is not a valid IP address
- **THEN** the page does not exist and Loki is not asked

#### Scenario: One query fails

- **WHEN** Loki refuses one of the queries
- **THEN** the page shows the others and names the problem

### Requirement: A limited look back

The page SHALL look back 7 days unless 24 hours or 30 days are chosen, and SHALL say that lines which
Loki no longer keeps are missing.

#### Scenario: Nothing in the period

- **WHEN** no query has a line with the address in the period
- **THEN** the page says so and still offers the other periods
