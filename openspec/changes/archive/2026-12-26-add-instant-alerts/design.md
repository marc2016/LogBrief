## Decisions

- **The last daily run is what a value is compared with**, with the same rule as in the daily
  report (`compare.remember_days`). "New" then means the same in both messages. Before the
  first daily run there is nothing to compare with, so there are no alerts.
- **Alerts do not change what the daily run remembers.** What was sent is kept apart from it.
  The daily report therefore still has the value as new, together with the rating and the
  numbers around it, and an alert that somebody overlooked comes up once more.
- **Sent means seen.** A value that was sent is not sent again for as long as it would count
  as seen after a daily run.
- **Without Claude.** An alert is decided by comparing numbers. Asking Claude would delay it,
  cost tokens at any time of the day and add one more thing that can fail. The rating follows
  in the daily report.
- **Each check covers the time since the last one that succeeded**, plus five minutes, because
  lines can reach Loki late. Nothing is lost when a check fails or the machine was off, and
  the overlap does no harm because every value is sent only once.
- **On without a setting.** Whoever wrote `new: alert` wants to know, so `watch` has defaults:
  every five minutes, with alerts. `silence` has none, because it depends on the logs.
- **An own file, `alerts.json`**, written only by `serve`, because `logbrief run` in a second
  process writes the state.
- **All that is new in one check is one message**, so a port scan does not ring twenty times.

## Risks / Trade-offs

- [A query that fails is only logged during the day] → the next check covers its time as well,
  and the daily report names queries that fail.
- [A count with ever-changing values rings all day] → `new: alert` is meant for values that
  hardly change; `known` leaves out single ones, and the alerts can be switched off.
