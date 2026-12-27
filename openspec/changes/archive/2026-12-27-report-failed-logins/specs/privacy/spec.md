## ADDED Requirements

### Requirement: Private fields

Claude SHALL get only placeholders for the values of fields that a query names as `private`, and
LogBrief SHALL put them back locally. This SHALL apply to fields of the same name in all queries.

#### Scenario: A password in the field for the user name

- **WHEN** somebody typed a password as user name and `user` is private
- **THEN** the report has it, and Claude gets a placeholder

#### Scenario: A faked placeholder

- **WHEN** a value looks like such a placeholder
- **THEN** no private value is put in its place
