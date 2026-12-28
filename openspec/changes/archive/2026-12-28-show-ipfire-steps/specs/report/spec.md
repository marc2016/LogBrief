## ADDED Requirements

### Requirement: Instructions for what stands out

When a query names instructions with `steps`, a report and a message between the reports SHALL show
them with the new values of its counts set to `alert`, naming the values to look for. The texts SHALL
be fixed ones of LogBrief in the language of the report. LogBrief SHALL NOT change anything in the
firewall.

#### Scenario: A new port forwarding

- **WHEN** a forwarding to port 22 of a device was used for the first time
- **THEN** the report says where in IPFire the rules are, which device and port to look for, and how
  to close or limit it

#### Scenario: Many at once

- **WHEN** more than three new values share their instructions
- **THEN** the instructions are shown once, with the first three values and the number of the others

#### Scenario: Without Claude

- **WHEN** Claude is switched off or fails
- **THEN** the instructions for what is new are there all the same
