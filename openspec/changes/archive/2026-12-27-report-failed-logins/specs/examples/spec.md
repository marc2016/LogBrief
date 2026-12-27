## ADDED Requirements

### Requirement: The example for failed logins

The example for logins SHALL report failed logins to Nextcloud and by SSH with address and user name,
SHALL send a message at once when they pile up, and SHALL keep the user names from Claude.

#### Scenario: A wrong password for Nextcloud

- **WHEN** Nextcloud logs a failed login or a failed second factor
- **THEN** the report counts it under its address and user name

#### Scenario: A failed connection by SSH

- **WHEN** a connection ends without a login, with a wrong password or without a fitting key
- **THEN** it is counted once

#### Scenario: A faked address

- **WHEN** the user name or the browser name contains text that looks like another address
- **THEN** the real address is counted

#### Scenario: Other lines of Nextcloud

- **WHEN** Nextcloud logs something else than a failed login
- **THEN** the line does not leave the machine
