## Decisions

- **Plain text everywhere.** ntfy and email show it alike, and no log text can become markup.
- **ntfy as JSON**, because titles with umlauts do not fit into HTTP headers. The priority
  follows the status, so that a phone can stay silent on quiet days.
- **At most 4,096 bytes for ntfy**, cut at a line. What matters is at the top, so only
  numbers are lost.
- **Email insists on encryption** unless `security: none` is set. Without it the password
  would go over the line readable if the server offers nothing.
- **Errors are cleaned of secrets** before they are logged; servers like to repeat the topic.

## Risks / Trade-offs

- [The report has real addresses, and ntfy.sh is a public server] → the README and
  `.env.example` recommend a topic that cannot be guessed, or an own server.
