## ADDED Requirements

### Requirement: Quiet hours

In the quiet hours, by default from 22:00 to 07:00 in the time zone of the schedule, LogBrief SHALL
send at once only what queries chosen as urgent find. Everything else SHALL wait, SHALL show on the
start page, and SHALL be in the next daily report, or in one message after the quiet hours if no
daily report has told it within an hour of being due or none is due within an hour after them. The
hours and the choice SHALL be changeable in the web interface, and the quiet hours can be switched
off. The message about missing logs SHALL NOT wait.

#### Scenario: A new device at night

- **WHEN** a device that was never there turns up at 01:00 and its query is not urgent
- **THEN** no message is sent, and the report of 07:00 has the device as new

#### Scenario: A new opening at night

- **WHEN** a port forwarding is used for the first time at 01:00 and its query is urgent
- **THEN** a message comes within one interval

#### Scenario: Failed logins at night

- **WHEN** a burst that is not urgent is found at night
- **THEN** the daily report names it at the top, with its number of lines

#### Scenario: The report comes at noon

- **WHEN** the quiet hours end at 07:00 and the daily report is due at 12:00
- **THEN** one message at 07:00 has everything that waited

#### Scenario: The report cannot be sent

- **WHEN** the daily report due at the end of the quiet hours has not arrived an hour later
- **THEN** a message has what waited, and is tried again until it arrives

#### Scenario: Nothing is urgent

- **WHEN** no query is chosen as urgent
- **THEN** everything that is found in the quiet hours waits
