# connection-map Specification

## Purpose

Showing who connects from where to which service.

## Requirements

### Requirement: Connections at a glance

The map SHALL show the connections since the full hour 23 hours ago by origin, service and kind:
reached, refused by the service, or blocked by the firewall. It SHALL offer them as a globe, as a
flow and as a net of single addresses.

#### Scenario: Somebody tries many services

- **WHEN** one address is refused by several services
- **THEN** the net shows it with a line to each of them

#### Scenario: Blocked at the firewall

- **WHEN** the firewall blocks connections from a country
- **THEN** the flow lets them end at the firewall

### Requirement: Single hours

The map SHALL show the whole period or one hour of it, and SHALL be able to play the hours one
after the other.

#### Scenario: A wave at night

- **WHEN** somebody picks the hour from 3 to 4
- **THEN** the graph and the table show only the connections of that hour

### Requirement: Where the connections come from

A query SHALL count for the map if its `connections` say which fields are the origin and the
service, or if it is one of the examples for Nginx Proxy Manager or IPFire. Lines of addresses
that are too many to be named SHALL still be counted.

#### Scenario: An existing configuration

- **WHEN** the queries of the examples are in use and nothing else is set
- **THEN** the map shows them

#### Scenario: No fitting query

- **WHEN** no query says anything about connections
- **THEN** the page explains what to add

#### Scenario: One query fails

- **WHEN** Loki refuses one of the queries
- **THEN** the map shows the others and names the problem

### Requirement: The same without the graph

Every number of the graph SHALL also be in a table that can be used with the keyboard. If the
device asks for less motion, nothing SHALL move by itself.

#### Scenario: Picking an address in the table

- **WHEN** somebody picks an address in the table
- **THEN** the graph and the table show only its connections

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

### Requirement: Nothing missing on the globe

A line on the globe SHALL begin only in the country that the connections come from. What comes from
the own country, from the home network, or from an unknown origin SHALL be shown with its number.

#### Scenario: Closer to the own country

- **WHEN** somebody zooms in on the own country
- **THEN** no line for its connections reaches into another country

#### Scenario: Mostly the home network

- **WHEN** most connections come from the home network
- **THEN** their number stands next to the home

### Requirement: From the map to an address

When a single address is picked on the map, the map SHALL offer a link to its page.

#### Scenario: Somebody who tries many services

- **WHEN** somebody picks an address in the net or in the table
- **THEN** a link to everything about this address appears above the table
