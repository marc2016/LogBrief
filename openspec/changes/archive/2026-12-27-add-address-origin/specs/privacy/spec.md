## ADDED Requirements

### Requirement: Origin of addresses

Claude SHALL get country and provider of addresses only if `origin.claude` is on. Addresses that
are to be replaced SHALL be replaced in any case.

#### Scenario: As delivered

- **WHEN** nothing is set
- **THEN** neither country nor provider is in what Claude gets

#### Scenario: Switched on

- **WHEN** `origin.claude` is on and all addresses are replaced
- **THEN** Claude gets country and provider next to the placeholder
