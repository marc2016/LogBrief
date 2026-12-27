## ADDED Requirements

### Requirement: Own queries are optional

The configuration SHALL need queries only if templates are switched off. If there is nothing to
count, the report SHALL say so.

#### Scenario: Only the address of Loki

- **WHEN** the file names only the address of Loki, and Loki has logs of IPFire
- **THEN** the report has the queries for IPFire

#### Scenario: Nothing to count

- **WHEN** there are no own queries and no logs of a template
- **THEN** the message says that there is nothing to count yet
