# Design

- **Delivering without reading.** Loki has no password, so an open port 3100 would let a
  taken-over proxy read all logs. `loki.source.api` of Alloy only accepts lines. The receiver
  sets the label `job` itself, so nobody can deliver lines as those of the firewall.
- **A Compose file of its own** for the collector, so that the proxy and it can be updated
  independently. It sees only the log folder, not the keys next to it.
- **The time of the line counts**, so that lines from before an outage are in the right period.
  It has only seconds, so identical lines within one second count once.
- **Anchored expressions.** Path and browser name are chosen by the visitor. Nginx escapes
  quotes in them, and the expressions read from the start of the line to the address.
- **No duration for websites.** The log format has none, and requests are not visits.
