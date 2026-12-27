## Decisions

- **An online service is asked.** Resolving an own name may give an internal address at home, and
  the target address in firewall logs depends on their format. The service learns only the address
  that every visited server sees.
- **api.ipify.org**: open source, no account, no limit, answers with the bare address over HTTPS and
  states that it logs no visitors.
- **On by default**, as it is of little use if one has to know about it. `own.detect` turns it off.
- **Remembered with the time it was last seen.** An address counts as the own one in logs that
  begin at most an hour after that, because it is asked for once an hour. Later it may belong to
  somebody else. The time it was first seen does not matter, so that logs from before are marked.
- **Marked, not left out.** Whoever wants that can enter it under `known`.
- **"Own address" replaces country and provider**, which say nothing more there.
- **Claude is always told.** It is no detail about a person and prevents wrong warnings. Provider,
  country and address stay hidden as before.
- **IPv6 by hand.** Each device has its own address, containers often have none, and the size of
  the own network cannot be seen from one address.

## Risks / Trade-offs

- [The service cannot be reached] → the last address stays in use; the log names the reason.
- [LogBrief goes online through a VPN] → it finds the address of the VPN; the README says so.
- [A wrong answer] → only a public IPv4 address is taken, and it changes nothing but the mark.
