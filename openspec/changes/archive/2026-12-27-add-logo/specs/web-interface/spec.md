## ADDED Requirements

### Requirement: Logo

The web interface SHALL show the logo of LogBrief in the header of every page, as the icon of the
browser tab and on the home screen of a phone, and on the map in place of the home. It SHALL be
recognisable in light and dark. The icons SHALL be sent without the password, as browsers may ask
for them without it.

#### Scenario: On the home screen

- **WHEN** somebody adds LogBrief to the home screen of a phone
- **THEN** its logo and its name stand there

#### Scenario: Without the password

- **WHEN** a password is set and a browser asks for the icon without it
- **THEN** it gets the icon, but nothing else
