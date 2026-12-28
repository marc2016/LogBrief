# examples Specification

## Purpose

What the examples that come with LogBrief have to do.

## Requirements

### Requirement: The IPFire example

The IPFire example SHALL lead from the syslog of the firewall to the report with one
`docker compose up`, and SHALL report every new opening from the outside at the top.

#### Scenario: A new port forwarding is used

- **WHEN** IPFire logs a connection as `DNAT` and `FORWARDFW` for a target that was not there before
- **THEN** the report has it at the top, counted once

#### Scenario: More addresses than Loki allows by default

- **WHEN** thousands of addresses are blocked on one day
- **THEN** they are counted without an error

### Requirement: Valid examples

All configurations that come with LogBrief SHALL be valid.

#### Scenario: A setting changes

- **WHEN** a change makes an example invalid
- **THEN** the tests fail

### Requirement: The Nginx Proxy Manager example

The example for Nginx Proxy Manager SHALL report which address reached which service, and SHALL
let the machine with the proxy deliver its logs without being able to read any.

#### Scenario: Somebody opens a service

- **WHEN** a request to a service is answered with a status below 400
- **THEN** the report has the service together with the address of the visitor

#### Scenario: A visitor fakes a log line

- **WHEN** the path or the browser name contains text that looks like another address or status
- **THEN** the real address and status are counted

#### Scenario: The proxy is taken over

- **WHEN** the machine with the proxy sends lines with the label of the firewall, or asks for logs
- **THEN** the lines are filed under the proxy, and no logs are handed out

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

### Requirement: The Pi-hole example

The example for Pi-hole SHALL report which devices ask and what was blocked, and SHALL NOT list
the domains that were not blocked.

#### Scenario: A domain is blocked

- **WHEN** Pi-hole blocks a domain by a list, an own entry or the answer of the upstream server
- **THEN** the report has the domain and the device

#### Scenario: A new device

- **WHEN** a device asks that was not there before
- **THEN** it is marked as new

#### Scenario: A domain that looks like an address

- **WHEN** the domain asked for contains text that looks like another device
- **THEN** the real device is counted

### Requirement: The Home Assistant example

The example for Home Assistant SHALL send refused logins and bans of new addresses at once, and
SHALL report which parts have errors.

#### Scenario: A wrong password

- **WHEN** an address that was not there before is refused
- **THEN** a message with this address is sent at once, whatever the browser calls itself

#### Scenario: The system log of Home Assistant OS

- **WHEN** an app delivers the logs of the whole system
- **THEN** only the lines of Home Assistant itself are kept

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

### Requirement: Outgoing connections in the IPFire example

The IPFire example SHALL read the logged connections from the green, blue and orange network to the
internet, without those for the time (NTP), and its README SHALL say which firewall rule is needed.

#### Scenario: A logged connection

- **WHEN** a rule with logging lets a device of the home network out
- **THEN** its line counts with device, server, protocol and port

#### Scenario: Other lines

- **WHEN** a connection comes from the internet or stays between the own networks
- **THEN** it does not count as outgoing

### Requirement: Instructions in the IPFire example

The IPFire example SHALL have instructions for forwardings, access to the firewall, blocked own
devices, alerts of the intrusion prevention system and new devices.

#### Scenario: Somebody uses the template

- **WHEN** the queries for IPFire are used without a change
- **THEN** their instructions are in the reports without any setting
