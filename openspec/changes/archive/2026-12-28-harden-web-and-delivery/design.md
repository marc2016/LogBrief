## Decisions

- **A limit instead of a lock.** After ten different wrong passwords, an address gets one attempt
  every ten seconds. A lock for hours would keep out the owner, too.
- **The same wrong password counts once in a row.** A page that is still open after the password
  changed refreshes itself with the old one.
- **IPv6 counts by /64**, because one device has a whole network of addresses.
- **The limit does not trust `X-Forwarded-For`.** Anybody can send it. Behind a proxy all devices
  therefore share one limit; the README says so.
- **Old short passwords keep working**, with a hint in the log. Otherwise an update would keep
  people out.
- **Names are only checked without a password.** With one, a public name behind a proxy is a normal
  setup.
- **Credentials belong to the address they were saved with**, also if that way of delivery was
  switched off in between.
- **Links become `hxxps://` and `www[.]`.** Bare domains stay, because they are often one's own
  services and part of what the report is about.
- **With something attached to an IPv6 address, everything attached is replaced**, because it cannot
  always be told where the address ends.

## Risks / Trade-offs

- [Some apps make links of bare domains] → the README says so.
- [GitHub pauses schedules in public repositories without activity for 60 days] → it sends a mail
  first, and the workflow can be started by hand.
- [The weekly image does not update by itself] → the README says how to get it.
