## ADDED Requirements

### Requirement: Limited attempts

After ten different wrong passwords from an address, the web interface SHALL look at only one
attempt every ten seconds from there, and SHALL log each wrong one with the address but without the
password. A new password SHALL have at least 12 characters. One that is already set SHALL keep
working.

#### Scenario: Many attempts

- **WHEN** an address has sent ten different wrong passwords and sends another one at once
- **THEN** it is not looked at, and the answer says when to try again

#### Scenario: A page that is still open

- **WHEN** a page sends the same old password again and again
- **THEN** it counts once

#### Scenario: A short password

- **WHEN** somebody enters a new password with 11 characters
- **THEN** nothing is saved and the page names the minimum

### Requirement: Names without a password

Without a password, the web interface SHALL answer only when it is opened by an IP address or by a
name of the home network.

#### Scenario: A name of the internet

- **WHEN** no password is set and a request names a host such as `logs.example.org`
- **THEN** it gets no report, and the page says to set a password

### Requirement: Credentials belong to an address

When the address of Loki, ntfy, the mail server or the webhook changes, the settings SHALL ask for
its credentials again, also if that way of delivery was off in between.

#### Scenario: Another address

- **WHEN** somebody changes the address of Loki and leaves its token as it is
- **THEN** nothing is saved or sent, and the page asks for the token
