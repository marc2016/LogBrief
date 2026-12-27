# Design

- **The same way as for the proxy.** A collector delivers to a receiver that sets the label `job`
  itself, so Loki stays closed. Each has its own port, and all can be added to one Alloy.
- **Pi-hole needs `misc.extraLogging`.** Otherwise the line about a blocked domain does not name
  the device. Answers and forwarding are dropped by the collector, as nothing counts them.
- **Anchored expressions.** A domain may contain spaces and an address, and the browser name in the
  log of Home Assistant is chosen by the visitor. So addresses are read from the start of the line.
- **The time of reading counts.** Pi-hole writes neither year nor time zone, and older versions of
  Home Assistant no time zone. Older lines are therefore skipped at the first start.
- **All questions only by device.** What somebody opened is nobody's business in a report. Only blocked
  domains are listed, and that count can be taken out.
- **No heartbeat for Home Assistant**, whose log is empty while all is well.
- **Home Assistant OS** writes no file since 2025.11. The receiver therefore also takes the system log
  from an app, keeps only the container of Home Assistant and removes the colours.
- **One example per installation.** The menu does not merge several; their queries can be added in
  the web interface.
