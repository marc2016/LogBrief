## ADDED Requirements

### Requirement: New devices in the IPFire example

The IPFire example SHALL report a device at once when it gets an address from the DHCP server of
the firewall and its hardware address was not seen within a year.

#### Scenario: A new device

- **WHEN** IPFire hands out an address to a hardware address that was not there before
- **THEN** a message names the device, its address, its hardware address and its network

#### Scenario: A known device gets another address

- **WHEN** a device that was seen before gets another address or changes its name
- **THEN** no message is sent

#### Scenario: A device with a misleading name

- **WHEN** the name of a device contains text that looks like another DHCP message
- **THEN** the real address, hardware address and network are reported
