## ADDED Requirements

### Requirement: Countries of nearly all connections

The map SHALL look up as many addresses of each hour as Loki may return. Connections that are too
many to be shown one by one SHALL be added up by country. Those without an address SHALL NOT be
called an unknown origin.

#### Scenario: Thousands of scanners

- **WHEN** the firewall blocked more addresses than the page can list
- **THEN** the rest still counts for its countries

#### Scenario: More than Loki returns

- **WHEN** an hour has more addresses than `source.max_series`
- **THEN** the lines of the others count among "others", and the table says that they are too many
