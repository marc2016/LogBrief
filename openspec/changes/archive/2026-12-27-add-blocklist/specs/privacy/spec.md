## ADDED Requirements

### Requirement: Matches with the blocklist

Claude SHALL be told which addresses are on the blocklist. Addresses that are to be replaced
SHALL be replaced in any case.

#### Scenario: A listed address

- **WHEN** all addresses are replaced and one of them is on the list
- **THEN** Claude gets the placeholder with the mark, but not the address
