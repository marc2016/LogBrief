## Decisions

- **Loki counts again instead of adding up the saved reports.** Saved reports have only the most
  frequent values, may cover other periods and exist only since LogBrief runs. Loki also applies
  today's known devices to both weeks.
- **One day at a time.** Each query is as big as one of the daily report, so a Loki that manages
  the daily report manages this one, also with its limit on the number of series.
- **Averages per day, not sums.** Loki may keep less than two weeks, and logs may have been
  missing. Days without logs are left out. Days next to a gap may be cut off, so they are
  left out too. With fewer than three days in either week, the weeks are not compared.
- **Trends are found by rule, not by Claude**, as with what is new. "More" is at least half as much
  again and more than chance. "Rising" is when at least 85 % of all pairs of days go up and the
  last three days have at least a quarter more than the first three. Single peaks are no rise.
- **Only values that rose are listed**, five per count. Falling totals are shown with the query.
- **`new: ignore` counts too**, but only with values that were there the week before: new
  scanners come every day, a service with more errors matters.
- **If Loki did not give all values of a day**, a missing one of the week before counts as much as
  the smallest that came, so that nothing looks like a rise that may be none.
- **A trend alone does not raise the status.** It is no alarm; Claude or the reader decides.
- **The reports themselves tell when the last weekly one was made**, so there is no further state.
- **It has its own name, `…_week`**, because it can be made in the same minute as the daily one.

## Risks / Trade-offs

- [14 times the work of a daily report for Loki] → once a week, one query after the other.
- [Two messages on Monday] → the day can be changed or the report switched off.
