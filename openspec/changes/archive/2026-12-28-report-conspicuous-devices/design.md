## Context

IPFire allows connections from the home network to the internet by default, and logs only what a rule
with logging matches. So the outgoing connections are not in the logs of most installations. What is
logged is one line per new connection, because packets of existing connections are accepted before the
rules, and at most ten lines a second for each rule. This comes from the documentation and mailing
list of IPFire; it was not checked on a real one.

## Decisions

- **Only in the daily report.** A country needs the comparison with weeks, and an interval needs
  hours of lines. Neither is urgent enough for a message at night.
- **A week of learning for each device.** Before that, everything is new. Fixed intervals found in
  this time are listed once as existing, so that one that has always been there can still be found.
  Countries are not, since the list would be long and say little.
- **Computers and phones contact new countries all the time.** Once a device did so on three days
  within 30 days, new countries are no longer reported for it until it calms down.
- **Times come from the lines themselves.** Loki counts all connections first. Only for pairs of
  device and server with at least 20 lines are the times read, at most 5,000 each and at most 300
  pairs, those of devices with few servers first.
- **What a fixed interval is:** at least 20 calls over at least three hours, of which four of five
  come after the same time or a multiple of it, with a tenth of tolerance. Lines within five seconds
  are one call.
- **Large services change their addresses.** An interval is remembered by device, provider and port,
  and by address as well, in case the list of providers is missing for a day.
- **Devices are told apart by their IP address.** That is what a report can link to and what all
  firewalls log. With a changed address, a device is learned anew, or is taken for the one before.
- **NTP is left out in the example.** Its servers are in many countries, change all the time and are
  asked at a fixed interval.

## Risks / Trade-offs

- [Software that varies its interval on purpose is missed] → the new country may still show it.
- [A new purpose at a provider that a device already calls at an interval is missed] → accepted, or
  every change at Amazon or Google would be reported.
- [Which servers a device contacts tells much about people] → `claude: false` in the example, and the
  report lists no servers other than those of findings.
