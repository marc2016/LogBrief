## Decisions

- **The threshold belongs to the count**, because it depends on the service. In the example it is
  five within ten minutes for an address at Nextcloud, which refuses an address after ten attempts
  within half an hour and then logs no more; ten within an hour for a user name there, for attempts
  from many addresses; and ten within ten minutes for an address with SSH.
- **Every minute is looked at**, with one range query since the last check that succeeded. A burst
  between two checks would otherwise be cut in half and missed.
- **Once a day per value.** Bursts do not depend on the daily run, so they also work before the
  first one, and what goes on neither rings at every check nor is forgotten.
- **User names do not go to Claude in the example.** Somebody may have typed a password there. The
  setting is with the query and not under `privacy`, so that it comes along when the query is
  copied. It applies by the name shown, in all queries, so that another query does not tell it.
- **Placeholders instead of leaving the field out**, so that Claude can still tell one user tried
  a hundred times from a hundred users.
- **For SSH, connections that ended without a login are counted.** Each of them has exactly one such
  line. `Failed password` and `Invalid user` count some attempts twice, and with keys only, there is
  no `Failed` line for an existing user at all.
- **One collector per machine**, with its own Compose file, for Loki directly or for a receiver that
  only takes lines. It drops all other lines of the Nextcloud log on the spot, since they can have
  file names.

## Risks / Trade-offs

- [An SSH server on the internet rings every day] → the README says to raise or drop `burst`.
- [User names are in the report, also in what Pushover gets] → they are what the report is about; the
  README says how to leave them out.
