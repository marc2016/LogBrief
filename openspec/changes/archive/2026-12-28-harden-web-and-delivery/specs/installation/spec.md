## ADDED Requirements

### Requirement: Length of the web password

The script SHALL ask again when a password for the web interface is typed that has fewer than 12
characters.

#### Scenario: A short password

- **WHEN** somebody types a password with five characters
- **THEN** the script names the minimum and asks again
