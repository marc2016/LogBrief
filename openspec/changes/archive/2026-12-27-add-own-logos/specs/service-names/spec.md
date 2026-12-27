## MODIFIED Requirements

### Requirement: Logos stay at home

Browsers SHALL load logos only from LogBrief. LogBrief SHALL bring the logos of well-known services
itself and SHALL ask others only for a logo whose address was set.

#### Scenario: Opening a report

- **WHEN** a page with logos is opened
- **THEN** the browser loads them only from LogBrief

## ADDED Requirements

### Requirement: Own logos

A service SHALL be able to have the address of a logo, at home or on the internet. LogBrief SHALL
download it once, keep it if it is a picture of at most 1 MB, and show it instead of any other logo.

#### Scenario: Saving an address

- **WHEN** somebody saves the address of a picture in the settings
- **THEN** the picture stands next to the service in reports, logs and on the map

#### Scenario: A wrong address

- **WHEN** there is no picture at a new address
- **THEN** nothing is saved and the form says why

#### Scenario: The server is gone

- **WHEN** a logo that is there cannot be renewed
- **THEN** it stays, and other changes are saved

#### Scenario: An SVG with a script

- **WHEN** somebody opens the logo on its own
- **THEN** the script does not run
