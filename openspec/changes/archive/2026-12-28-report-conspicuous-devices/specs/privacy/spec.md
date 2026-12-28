## ADDED Requirements

### Requirement: Additions to findings about devices

Claude SHALL NOT get the name, the country and the interval that LogBrief itself adds to a finding
about a device.

#### Scenario: A new country

- **WHEN** a query of outgoing connections is not kept from Claude and a device contacts a new country
- **THEN** Claude gets the finding without the name of the device and the country
