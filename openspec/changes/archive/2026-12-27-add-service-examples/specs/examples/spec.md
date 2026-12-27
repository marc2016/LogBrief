## ADDED Requirements

### Requirement: The Pi-hole example

The example for Pi-hole SHALL report which devices ask and what was blocked, and SHALL NOT list
the domains that were not blocked.

#### Scenario: A domain is blocked

- **WHEN** Pi-hole blocks a domain by a list, an own entry or the answer of the upstream server
- **THEN** the report has the domain and the device

#### Scenario: A new device

- **WHEN** a device asks that was not there before
- **THEN** it is marked as new

#### Scenario: A domain that looks like an address

- **WHEN** the domain asked for contains text that looks like another device
- **THEN** the real device is counted

### Requirement: The Home Assistant example

The example for Home Assistant SHALL send refused logins and bans of new addresses at once, and
SHALL report which parts have errors.

#### Scenario: A wrong password

- **WHEN** an address that was not there before is refused
- **THEN** a message with this address is sent at once, whatever the browser calls itself

#### Scenario: The system log of Home Assistant OS

- **WHEN** an app delivers the logs of the whole system
- **THEN** only the lines of Home Assistant itself are kept
