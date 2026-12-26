## Decisions

- **Pages made on the server, without any script.** The content comes from logs, so an
  attacker chooses part of it. All texts are escaped by the template function, and the
  security policy of the pages forbids scripts, so that a gap would not be enough.
- **In the same process as the schedule**, with Node's own HTTP server. No framework, no
  second container.
- **Only GET.** There is nothing to change, so no other site can trigger anything either.
- **Reachable only from the machine itself at first.** To open it for the home network is a
  deliberate step (`WEB_BIND`), and the place where the README recommends a password.
- **Logs are the newest 200 lines** of a query with a search text. Whoever wants more has
  Grafana.

## Risks / Trade-offs

- [No encryption, so the password can be read in the home network] → a reverse proxy can add
  HTTPS; the page is not meant for the internet.
