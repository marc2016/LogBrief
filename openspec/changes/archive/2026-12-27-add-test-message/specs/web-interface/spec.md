## ADDED Requirements

### Requirement: Testing a way of delivery

The settings SHALL offer a button for each way of delivery that saves the page and sends a test
message on that way only. The page SHALL then say whether the service took it, or the reason why
not, without any credential.

#### Scenario: The credentials are right

- **WHEN** somebody enters the token and the user key of Pushover and presses the button
- **THEN** both are saved, a message named as a test is sent and the page says so

#### Scenario: Pushover refuses the token

- **WHEN** Pushover answers that the token is invalid
- **THEN** the page says that it was saved but not sent, and names the reason of Pushover

#### Scenario: Something is missing

- **WHEN** the button is pressed while a credential is missing
- **THEN** nothing is sent and the page says what is missing

#### Scenario: Saving with the return key

- **WHEN** somebody presses the return key in a field
- **THEN** the page is saved and no test message is sent
