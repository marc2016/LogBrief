## Decisions

- **A TLS handshake instead of the files of the proxy.** It shows what visitors get, also when a
  renewed certificate was not loaded, and needs no access to the machine of the proxy. No request
  is sent, and an invalid certificate is accepted, because only its dates are read.
- **Domains come from the logs.** The queries that the map knows as `reached` or `refused` name
  them, so with the Nginx Proxy Manager nothing has to be set.
- **Domains from the logs are not trusted.** Visitors choose the name they ask for. LogBrief
  therefore connects only to the own public address, to internal ones, or to the address under
  `certificates.connect`, only on port 443, and at most to 50 of them. What does not answer with a
  certificate for that name is not reported. Domains in the configuration are checked wherever they are,
  and reported if that fails.
- **`certificates.connect` for the reverse proxy.** Not every router lets devices at home reach
  the own public address. With the address of the proxy, LogBrief asks it directly.
- **Two weeks, or a third of the lifetime if that is shorter.** Let's Encrypt certificates are
  usually renewed when a third is left. Certificates of six days would otherwise always be reported.
- **Found domains are remembered for 30 days** if they had a certificate, so that a service that nobody
  visits for a day is still checked.
- **One warning per certificate**, because a wildcard certificate may stand for many domains.
- **Claude does not get the warnings.** The dates need no rating, and the domains may come from a
  query that Claude must not see. The report itself makes the status worse, as for new values.

## Risks / Trade-offs

- [A found service that is unreachable is only shown in the settings] → a service that was given
  up would be reported for a month otherwise. Important ones can be added under `domains`.
- [Only TLS from the first byte, no STARTTLS] → enough for web services.
