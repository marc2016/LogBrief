# rating-corrections Specification

## Purpose

Telling LogBrief where Claude was wrong, seeing how often that happens, and using it for later
ratings.

## Requirements

### Requirement: Marking a rating as wrong

With a password for the web interface, the page of a report SHALL offer to mark the rating by Claude
and each of its findings as too serious, too harmless or not true, with an optional note. A
correction SHALL be shown there, and it SHALL be possible to change and remove it. Only the pages of
LogBrief themselves SHALL be able to save one.

#### Scenario: A harmless finding

- **WHEN** somebody marks a finding as too serious and writes why
- **THEN** the report shows that next to the finding

#### Scenario: Nothing chosen

- **WHEN** the form is sent without saying what is wrong
- **THEN** nothing is saved, the page says so and the note is still there

#### Scenario: Without a password

- **WHEN** no password is set
- **THEN** there is no link, and a sent form is refused

### Requirement: How often Claude was wrong

The web interface SHALL show in how many of the kept reports with a rating something was marked, and
SHALL say that what is not marked counts as right. It SHALL list all corrections.

#### Scenario: Two mistakes in one report

- **WHEN** four reports have a rating and two findings of one of them were marked
- **THEN** the page says 1 of 4

#### Scenario: A report that was removed

- **WHEN** the report of a correction is not kept any more
- **THEN** the correction is still listed, and does not count in the share

### Requirement: Corrections for the next ratings

For a rating, Claude SHALL get the newest 30 corrections with what it said, what was wrong and the
note. IP addresses and values of private fields SHALL be replaced in them as in the summary. A
correction SHALL NOT keep LogBrief from reporting what is new.

#### Scenario: The same thing the next day

- **WHEN** a finding was marked as too serious and the next report is made
- **THEN** Claude gets the correction together with the summary

#### Scenario: A private user name in a finding

- **WHEN** `user` is private and a marked finding names a user
- **THEN** Claude gets a placeholder for it, also after the report was removed

#### Scenario: Something new

- **WHEN** a value is new and Claude rates it as fine because of a correction
- **THEN** the report still names it and asks for attention
