## Decisions

- **Local lists instead of an online service**, which would learn the addresses of all visitors.
- **`user-country` and `iptoasn-asn` of [ip-location-db](https://github.com/sapics/ip-location-db)**.
  Both are in the public domain (PDDL), need no account and are built daily. MaxMind GeoLite2
  needs an account and has a restrictive licence; DB-IP and IPinfo Lite ask for attribution next
  to the data.
- **Downloaded at run time, not part of the image.** Lists in the image would only be as new as
  the image, and it stays free of data of others.
- **No checksum.** The lists change every day, so there is none to compare with. A manipulated
  list could only show wrong names: they are cleaned like log text and decide nothing.
- **Looked up when a page is shown**, so older reports and the logs have it too. The report also
  keeps what was found, for the text that is sent.
- **The values themselves stay as they are.** Comparing, known devices and searching still work
  with the address alone.
- **Claude does not get country and provider by default.** A small provider can say much about
  who somebody is, and what was sent cannot be taken back. `origin.claude` allows it.

## Risks / Trade-offs

- [The country is an estimate, and with a VPN it is that of the VPN] → the README says so.
- [GitHub cannot be reached] → the old lists stay in use, or the report comes without; the log
  names the reason. It is no problem of the report, whose numbers are right.
- [Messages get longer, and Pushover cuts them at 1,024 characters] → names of providers are
  cut at 40 characters, and the most important still comes first.
