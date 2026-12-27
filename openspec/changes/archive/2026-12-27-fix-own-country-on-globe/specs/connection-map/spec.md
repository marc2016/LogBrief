## ADDED Requirements

### Requirement: Nothing missing on the globe

A line on the globe SHALL begin only in the country that the connections come from. What comes from
the own country, from the home network, or from an unknown origin SHALL be shown with its number.

#### Scenario: Closer to the own country

- **WHEN** somebody zooms in on the own country
- **THEN** no line for its connections reaches into another country

#### Scenario: Mostly the home network

- **WHEN** most connections come from the home network
- **THEN** their number stands next to the home
