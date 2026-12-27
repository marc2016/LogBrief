# report-questions Specification

## Purpose

Asking Claude about a report, what it gets for that, and how often.

## Requirements

### Requirement: Asking about a report

The web interface SHALL take questions about a report that has numbers, SHALL have Claude answer
them, and SHALL show and keep the answers with the report until it is removed.

#### Scenario: A question about a time

- **WHEN** somebody asks what happened at three o'clock
- **THEN** Claude gets the counts of that hour, and the answer appears below the report

#### Scenario: A further question

- **WHEN** somebody asks about the same report again
- **THEN** Claude also gets the questions before it with their answers

#### Scenario: Claude fails

- **WHEN** there is no answer
- **THEN** the question is shown with the reason

### Requirement: Only counts for an answer

For a question, Claude SHALL get the summary of the report and counts of its queries in sections
of the period, without known devices, and no log lines. IP addresses SHALL be replaced as for the
rating, also in the question.

#### Scenario: An address in the question

- **WHEN** a question names an address that is to be replaced
- **THEN** Claude gets the same placeholder for it in the question and in the counts, and the
  answer has the address

#### Scenario: Logs that are gone

- **WHEN** Loki cannot count the period of the report any more
- **THEN** Claude answers from the summary and is told what is missing

### Requirement: Limited questions

LogBrief SHALL answer one question at a time and only as many within 24 hours as
`claude.questions_per_day` says, 20 if it is not set. With 0 nobody SHALL be able to ask.

#### Scenario: The limit is reached

- **WHEN** as many questions as allowed were asked within 24 hours
- **THEN** the page says so and no further one goes to Claude

### Requirement: Only the page can ask

Only the pages of LogBrief themselves SHALL be able to ask, with the password if one is set.

#### Scenario: Another web page tries it

- **WHEN** a question does not have the token of the page
- **THEN** it is refused and Claude is not started

### Requirement: Nothing more than for the report

A question SHALL NOT give Claude more than the rating of a report gets: queries kept from Claude and
queries that no longer exist SHALL be left out, and values of private fields SHALL be replaced, also
in the headline, the question itself and earlier answers.

#### Scenario: A private user name in an earlier answer

- **WHEN** an answer named a user, `user` is private, and somebody asks again
- **THEN** Claude gets a placeholder for it
