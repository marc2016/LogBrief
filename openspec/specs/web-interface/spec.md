# web-interface Specification

## Purpose

Looking at reports and logs in the browser.

## Requirements

### Requirement: The state at a glance

The start page SHALL show the last report: whether all is fine or what has to be done, what
is new, the rating by Claude, the numbers, and when the next report comes.

#### Scenario: A quiet day

- **WHEN** the last report has the status "all fine"
- **THEN** the page says so and that nothing has to be done

#### Scenario: Something new

- **WHEN** the last report has a new opening
- **THEN** it is shown above the numbers, together with the next step from the rating

#### Scenario: No report yet

- **WHEN** there has not been a run
- **THEN** the page says when the first report comes

### Requirement: Looking things up

The web interface SHALL list all kept reports and show each of them, and SHALL show the
newest lines of a query with their fields as columns, for a chosen period and search text.

#### Scenario: Searching the logs

- **WHEN** somebody searches a query for an address
- **THEN** the newest lines that contain it are shown, the text being searched literally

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

### Requirement: Starting a report

The start page SHALL have a button that starts a report, SHALL say while one is being made,
and SHALL show it when it is ready. Only the page itself SHALL be able to start one.

#### Scenario: Pressing the button

- **WHEN** somebody presses the button
- **THEN** the page says that a report is being made, and shows it as soon as it is ready

#### Scenario: Another web page tries it

- **WHEN** a request to start a report does not have the token of the page
- **THEN** it is refused and no report is made

### Requirement: Missing logs on the start page

While a reported outage of the logs goes on, the start page SHALL say so above the last report.

#### Scenario: All was fine in the morning

- **WHEN** the last report says that all is fine and logs have stopped since
- **THEN** the start page first says that no logs arrive and since when

### Requirement: Readable on every device

The web interface SHALL follow the light or dark theme of the device, and SHALL be usable on a
phone without scrolling sideways through the page. A state SHALL never be shown by colour alone.

#### Scenario: Logs on a phone

- **WHEN** the logs are opened on a phone
- **THEN** each line is shown below its fields, within the width of the screen

### Requirement: Change since the last run

The page of a report SHALL show the total of each query together with its change since the last
run, if that covered about the same time.

#### Scenario: More than the day before

- **WHEN** a query has 1234 lines and had 1000 the day before
- **THEN** the page shows 1234, the change of +23 % and the 1000 of before

### Requirement: Changing settings

The web interface SHALL offer the settings and credentials sorted by topic, SHALL check a change
like the files and SHALL apply it at once. Only the pages themselves SHALL be able to change
something. The port, the data directory and delivery to files SHALL stay in the file.

#### Scenario: Another time

- **WHEN** somebody changes the time of the report and saves
- **THEN** the page confirms it and the start page names the new time of the next report

#### Scenario: A mistake

- **WHEN** a value does not fit
- **THEN** nothing is saved, the field is marked and what was typed is still there, except for credentials

#### Scenario: Back to the files

- **WHEN** somebody resets a topic
- **THEN** its settings and credentials are those of the files again

### Requirement: Testing a way of delivery

The settings SHALL offer a button for each way of delivery that saves the page and sends a test
message on that way only. The page SHALL then say whether the service took it, or the reason why
not, without any credential.

#### Scenario: The credentials are right

- **WHEN** somebody enters the token and the user key of Pushover and presses the button
- **THEN** both are saved, a message named as a test is sent and the page says so

#### Scenario: Pushover refuses the token

- **WHEN** Pushover answers that the token is invalid
- **THEN** the page says that it was saved but not sent, and names the reason of Pushover

#### Scenario: Something is missing

- **WHEN** the button is pressed while a credential is missing
- **THEN** nothing is sent and the page says what is missing

#### Scenario: Saving with the return key

- **WHEN** somebody presses the return key in a field
- **THEN** the page is saved and no test message is sent

### Requirement: Settings need a password

Without a password for the web interface, its settings pages SHALL neither show nor change
anything, and SHALL say how to set one.

#### Scenario: No password

- **WHEN** no password is set and somebody opens the settings
- **THEN** the page explains `WEB_PASSWORD` and has no form

### Requirement: Credentials stay hidden

The web interface SHALL never show a credential, only whether it is set.

#### Scenario: Opening the page of the delivery

- **WHEN** a token for Pushover is set
- **THEN** the page says so and does not contain the token

### Requirement: Taking over the credentials

The settings SHALL list the credentials that come from the environment and SHALL take them over
with one button, so that they are no longer needed there.

#### Scenario: Without the file afterwards

- **WHEN** the credentials were taken over and LogBrief starts without them in the environment
- **THEN** it works as before, with the same password for the web interface

### Requirement: Graphs in a report

The page of a report SHALL show for each query its lines over the period, and its total next to
those of up to 30 earlier days whose reports cover about the same time.

#### Scenario: A wave at night

- **WHEN** most lines of a query came between 3 and 4 o'clock
- **THEN** the graph has its highest column there

#### Scenario: An older report

- **WHEN** a report was made before there were graphs
- **THEN** its page has no graph over the period and is otherwise complete

#### Scenario: The first days

- **WHEN** there are fewer than three days to compare
- **THEN** there is no graph for the comparison

### Requirement: Graph of the logs

The logs page SHALL show how many lines match the query and the search text over the chosen
period, including those that are too many for the list.

#### Scenario: Searching for an address

- **WHEN** somebody searches the last 24 hours for an address
- **THEN** a graph above the lines shows in which hours it turned up

### Requirement: Graphs without a mouse or sight

Every number of a graph SHALL also be available as text.

#### Scenario: Screen reader

- **WHEN** somebody unfolds the numbers below a graph
- **THEN** a table lists the time and count of each column

### Requirement: The weekly report in the web interface

The web interface SHALL show the weekly report on a page of its own, marked as such among the
reports. The start page SHALL keep showing the last daily report and lead to the
weekly one for a day after it was made.

#### Scenario: After the weekly report

- **WHEN** the weekly report was made after the daily one
- **THEN** the start page shows the daily one, and for a day a link to the weekly one

#### Scenario: Two weeks side by side

- **WHEN** somebody opens a weekly report
- **THEN** each query has a graph with the days of both weeks, the week before in a paler colour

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

### Requirement: Instructions next to what they are for

The web interface SHALL show instructions below the new values they are for, and with a finding of
Claude so that they can be opened there.

#### Scenario: Opening them

- **WHEN** somebody opens the instructions of a finding
- **THEN** the steps appear below it, without scripts

### Requirement: Limited attempts

After ten different wrong passwords from an address, the web interface SHALL look at only one
attempt every ten seconds from there, and SHALL log each wrong one with the address but without the
password. A new password SHALL have at least 12 characters. One that is already set SHALL keep
working.

#### Scenario: Many attempts

- **WHEN** an address has sent ten different wrong passwords and sends another one at once
- **THEN** it is not looked at, and the answer says when to try again

#### Scenario: A page that is still open

- **WHEN** a page sends the same old password again and again
- **THEN** it counts once

#### Scenario: A short password

- **WHEN** somebody enters a new password with 11 characters
- **THEN** nothing is saved and the page names the minimum

### Requirement: Names without a password

Without a password, the web interface SHALL answer only when it is opened by an IP address or by a
name of the home network.

#### Scenario: A name of the internet

- **WHEN** no password is set and a request names a host such as `logs.example.org`
- **THEN** it gets no report, and the page says to set a password

### Requirement: Credentials belong to an address

When the address of Loki, ntfy, the mail server or the webhook changes, the settings SHALL ask for
its credentials again, also if that way of delivery was off in between.

#### Scenario: Another address

- **WHEN** somebody changes the address of Loki and leaves its token as it is
- **THEN** nothing is saved or sent, and the page asks for the token
