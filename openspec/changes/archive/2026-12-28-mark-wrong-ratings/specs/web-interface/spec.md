## MODIFIED Requirements

### Requirement: Safe to show

The web interface SHALL NOT change anything other than starting a report, asking Claude
and, with a password, the settings and the corrections of ratings. It SHALL show texts from logs as text only and SHALL ask for the password if one is
set. It SHALL allow no scripts, except on the map: there only files of LogBrief, which SHALL reach
no other server.

#### Scenario: HTML in a log line

- **WHEN** a value contains a script element
- **THEN** it is shown as text

#### Scenario: Without the password

- **WHEN** a password is set and a request does not have it
- **THEN** nothing of the reports, logs or settings is sent, no report can be started, no question asked and no setting or correction changed

#### Scenario: Scripts on the map

- **WHEN** the map is opened
- **THEN** its policy allows scripts and connections only from LogBrief itself, and none within the page
