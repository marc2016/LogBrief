## ADDED Requirements

### Requirement: Alerts of the IPFire intrusion prevention system

The IPFire example SHALL count the alerts of the intrusion prevention system, SHALL tell dropped
packets from those only detected, and SHALL report own devices that stand out at once.

#### Scenario: An attack from the outside is detected

- **WHEN** IPFire logs an alert whose source is a public address
- **THEN** the report has the rule, its priority and whether the packet was dropped

#### Scenario: An own device stands out

- **WHEN** IPFire logs an alert whose source is a private address, for a rule not seen before
- **THEN** a message with the device and the rule is sent at once

#### Scenario: The reporter logs an error of its own

- **WHEN** a line of the same program is no alert
- **THEN** it is not counted
