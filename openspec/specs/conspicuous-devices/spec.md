# conspicuous-devices Specification

## Purpose

What stands out about own devices in their outgoing connections, and how it is learned.

## Requirements

### Requirement: Countries that are new for a device

For queries that name their lines as outgoing connections, the daily report SHALL name at the top
each device that contacted a country it had not contacted within 90 days. It SHALL do so only once a
device has been known for a week, and SHALL leave out devices that did so on three days within the
last 30.

#### Scenario: A camera contacts another country

- **WHEN** a device that has only contacted Germany for weeks contacts a server in another country
- **THEN** the report names the device, the country and the server, and asks to have a look

#### Scenario: A new device

- **WHEN** a device was first seen less than a week ago
- **THEN** its countries are learned and not reported

#### Scenario: A phone

- **WHEN** a device contacted new countries on three days within 30 days
- **THEN** further ones are learned and not reported

#### Scenario: No list of countries

- **WHEN** the country of a server is not known
- **THEN** nothing is reported about it

### Requirement: Calls at a fixed interval

For the same queries, the daily report SHALL name each device that began to contact the same server
at a fixed interval, together with the interval. In the first week of a device, these SHALL be listed
as existing instead.

#### Scenario: Every minute

- **WHEN** a device that has been known for a week begins to contact a server every minute
- **THEN** the report names the device, the server, the port and the interval

#### Scenario: Some calls are missing

- **WHEN** single calls are missing or come a little late
- **THEN** the interval is found nevertheless

#### Scenario: A person at a computer

- **WHEN** a device contacts a server often, but at irregular times
- **THEN** nothing is reported about it

#### Scenario: The service changes its address

- **WHEN** a device goes on with another address of the same provider and the same port
- **THEN** it is not reported again

### Requirement: Nothing is lost or made up

What was learned SHALL be kept only if the report arrived. Known entries SHALL be left out. If Loki
cannot answer, the report SHALL say so, and what was learned before SHALL stay.

#### Scenario: The report could not be sent

- **WHEN** a finding is in a report that did not arrive
- **THEN** the next report has it again

#### Scenario: No outgoing connections in the logs

- **WHEN** the query finds no lines
- **THEN** the report has nothing about devices, and no problem
