# privacy Specification

## Purpose

Which IP addresses are kept from Claude and how they get back into the report.

## Requirements

### Requirement: Replacing IP addresses

LogBrief SHALL replace the configured IPv4 and IPv6 addresses by placeholders in everything
that Claude gets, and SHALL put them back locally. By default these are all addresses.

#### Scenario: Back and forth

- **WHEN** a text with addresses is replaced and restored
- **THEN** it is the same text as before

#### Scenario: Only public addresses

- **WHEN** only public addresses are to be replaced
- **THEN** private ones stay readable

#### Scenario: A faked placeholder

- **WHEN** a log line contains a text that looks like a placeholder
- **THEN** no address is put in its place

### Requirement: Origin of addresses

Claude SHALL get country and provider of addresses only if `origin.claude` is on. Addresses that
are to be replaced SHALL be replaced in any case.

#### Scenario: As delivered

- **WHEN** nothing is set
- **THEN** neither country nor provider is in what Claude gets

#### Scenario: Switched on

- **WHEN** `origin.claude` is on and all addresses are replaced
- **THEN** Claude gets country and provider next to the placeholder

### Requirement: Matches with the blocklist

Claude SHALL be told which addresses are on the blocklist. Addresses that are to be replaced
SHALL be replaced in any case.

#### Scenario: A listed address

- **WHEN** all addresses are replaced and one of them is on the list
- **THEN** Claude gets the placeholder with the mark, but not the address

### Requirement: Private fields

Claude SHALL get only placeholders for the values of fields that a query names as `private`, and
LogBrief SHALL put them back locally. This SHALL apply to fields of the same name in all queries.

#### Scenario: A password in the field for the user name

- **WHEN** somebody typed a password as user name and `user` is private
- **THEN** the report has it, and Claude gets a placeholder

#### Scenario: A faked placeholder

- **WHEN** a value looks like such a placeholder
- **THEN** no private value is put in its place

### Requirement: Keeping a query from Claude

LogBrief SHALL leave out the numbers and new values of a query from what Claude gets if
`claude: false` is set on it. The report SHALL still have them.

#### Scenario: Names of devices

- **WHEN** a query with names of devices has `claude: false` and finds a new one
- **THEN** the report has the device at the top, and Claude does not get its name

### Requirement: Additions to findings about devices

Claude SHALL NOT get the name, the country and the interval that LogBrief itself adds to a finding
about a device.

#### Scenario: A new country

- **WHEN** a query of outgoing connections is not kept from Claude and a device contacts a new country
- **THEN** Claude gets the finding without the name of the device and the country

### Requirement: Addresses with something attached

LogBrief SHALL also replace an IPv6 address when a port or a word is attached to it without
brackets. If it cannot tell where the address ends, it SHALL replace what is attached as well.

#### Scenario: A port without brackets

- **WHEN** a value is `2001:db8:1:2:3:4:5:6:443`
- **THEN** Claude gets a placeholder, and the report has the value
