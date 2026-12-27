## ADDED Requirements

### Requirement: Marking as known in the web interface

With a password, the web interface SHALL offer to mark the values of a report and of a log line as
known, and SHALL let the user choose which fields have to match, for which queries, and a name.
Only the page itself SHALL be able to do so. It SHALL NOT take a network from the logs as a value.

#### Scenario: A harmless device

- **WHEN** somebody marks an address in a report
- **THEN** the report shows it as known, and the next report leaves its lines out

#### Scenario: An address with a port

- **WHEN** a row has an address and a port and somebody leaves both chosen
- **THEN** the address with another port is still reported

#### Scenario: No password

- **WHEN** no password is set
- **THEN** nothing is offered to be marked and nothing can be marked

#### Scenario: A logged network

- **WHEN** a logged value is `0.0.0.0/0`
- **THEN** it cannot be marked

### Requirement: Listing and removing known entries

The settings SHALL list all known entries with what they match, also those from the file, and SHALL
offer to remove each of them.

#### Scenario: Marked by mistake

- **WHEN** somebody removes an entry
- **THEN** its lines are counted again from the next report on, and the other entries stay

#### Scenario: An old page

- **WHEN** the list has changed since the page was opened and the entry is no longer in its place
- **THEN** nothing is removed and the page shows the list as it is now
