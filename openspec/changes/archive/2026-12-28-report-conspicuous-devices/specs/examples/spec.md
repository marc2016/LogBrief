## ADDED Requirements

### Requirement: Outgoing connections in the IPFire example

The IPFire example SHALL read the logged connections from the green, blue and orange network to the
internet, without those for the time (NTP), and its README SHALL say which firewall rule is needed.

#### Scenario: A logged connection

- **WHEN** a rule with logging lets a device of the home network out
- **THEN** its line counts with device, server, protocol and port

#### Scenario: Other lines

- **WHEN** a connection comes from the internet or stays between the own networks
- **THEN** it does not count as outgoing
