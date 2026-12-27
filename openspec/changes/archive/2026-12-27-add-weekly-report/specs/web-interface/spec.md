## ADDED Requirements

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
