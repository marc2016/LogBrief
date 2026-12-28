## ADDED Requirements

### Requirement: Addresses with something attached

LogBrief SHALL also replace an IPv6 address when a port or a word is attached to it without
brackets. If it cannot tell where the address ends, it SHALL replace what is attached as well.

#### Scenario: A port without brackets

- **WHEN** a value is `2001:db8:1:2:3:4:5:6:443`
- **THEN** Claude gets a placeholder, and the report has the value
