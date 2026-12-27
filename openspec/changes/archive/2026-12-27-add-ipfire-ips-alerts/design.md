# Design

- **The format** comes from the source of `suricata-reporter`, which IPFire uses since Core
  Update 198. It writes the `fast.log` format of Suricata to syslog, always switched on:
  `suricata-reporter[<pid>]: [Drop] [**] [<gid>:<sid>:<rev>] <signature> [**]
  [Classification: …] [Priority: <n>] {<protocol>} <source>:<port> -> <target>:<port>`.
  `[Drop]` is missing if the packet was only detected.
- **Only alerts count.** The same program also logs its own errors, which have no classification.
- **Two queries by source.** From the internet something is detected all the time; a message for
  each would be noise. An own device as the source is rare and can mean an infection.
- **No target port.** For ICMP the line has the type and code in its place.
