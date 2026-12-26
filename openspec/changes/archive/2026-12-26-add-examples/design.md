## Decisions

- **`FORWARDFW` coming in on red** is an opening. `DNAT` is the same connection once more.
- **Access to the firewall itself (`INPUTFW`) is a query of its own.** Its target is the
  public address, which changes daily on many lines and would always look new.
- **`remember_days: 7`** for IPFire, because a forwarding shows only when it is used.
- **Sources of blocked packets are not compared**; there are thousands of new ones each day.
- **Loki is not published** to the network, only Alloy's syslog port, LogBrief and Grafana.

## Risks / Trade-offs

- [Openings without logging or without use stay unseen] → said clearly in the README.
