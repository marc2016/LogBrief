## Decisions

- **Off unless configured.** How long silence is normal depends on the logs. A firewall writes
  every minute, a small service perhaps once a day. The IPFire example switches it on.
- **`watch.silence` needs `source.heartbeat`.** The other queries may be empty for hours without
  anything being wrong.
- **One message per outage, one at its end.** The outage is remembered in `watch.json`, so a
  restart does not repeat the message. It is not part of `state.json`, because `logbrief run`
  may write that at the same time from another process.
- **Only a message that arrived counts.** If the firewall is down, the internet may be too.
  Then the message is tried again at every check. If the logs are back before it could be sent,
  nothing is sent.
- **An unreadable Loki counts only after the same time**, so that its restart or update is no
  alarm.
- **No alarm right after a start.** If the machine was off or asleep, the time before is empty
  by nature. The time counts from the first check on.
- **The messages are not saved as reports.** Otherwise "logs arrive again" would replace the
  daily report on the start page. The start page shows the outage above the report instead.
- **The checks run in the loop of the daily run**, one after the other, so nothing overlaps.
  They ask Loki without repetition; the next check is the repetition.

## Risks / Trade-offs

- [A slow check or run delays the other] → a check waits at most `source.timeout_seconds`.
- [LogBrief itself is down] → it cannot report that; this needs a monitor from the outside.
