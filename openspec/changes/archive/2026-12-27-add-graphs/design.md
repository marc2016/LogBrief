## Decisions

- **SVG from the server, no library and no scripts.** The pages keep their strict content
  policy. Positions are percentages, so a graph fits every width without distorting its text.
- **A value appears above the graph when a column is pointed at or tapped**, by CSS alone. Below
  each graph the same numbers can be unfolded as a table, for keyboards and screen readers.
- **Loki counts the sections with one range query.** Loki may move the points of such a query to
  multiples of the step. The query therefore asks for such points and moves the counted range
  back with `offset`, so that the sections fit the period exactly.
- **About 24 to 36 sections**: 2 minutes for an hour, one hour for a day, 6 hours for a week.
- **A missing graph is no problem of the report.** If only this query fails, the numbers are
  still right, and the report comes without the graph.
- **The comparison uses the kept reports**, so it works for the past as well and asks nothing of
  Loki. It takes the first report of each day, up to 30, if it covers about the same time; a
  report over a missed morning would look like a peak.

## Risks / Trade-offs

- [One more query on a slow Loki] → it counts the same lines as the total and runs once a day.
- [If the period is no multiple of the step, the first section is shorter] → its times say so.
