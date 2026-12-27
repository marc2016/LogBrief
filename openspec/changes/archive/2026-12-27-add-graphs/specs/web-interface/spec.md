## ADDED Requirements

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
