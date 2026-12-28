## Decisions

- **LogBrief connects to the watchdog, not the other way round.** The watchdog may be in a DMZ,
  which must not reach the home network. By default, IPFire allows green to orange and closes
  orange to green.
- **One rule: signs stop when something is wrong.** The watchdog needs neither the schedule nor the
  time zone of LogBrief. A missing report shows by the signs stopping when it was due, and an outage
  during the day is noticed as well, which matters for the alerts at once.
- **An hour of silence by default, at least 15 minutes.** No sign comes during a run, which may take
  45 minutes with all its repetitions.
- **The watchdog is the same image with another command.** It has the ways of delivery already, and
  there is nothing else to publish. It is set up by the environment alone.
- **The address contains a token.** Other machines in the DMZ could otherwise feign signs of life.
  It is a secret like `WEBHOOK_URL`, and a plain call also fits services such as Healthchecks.
- **Silence is measured by a clock that never jumps.** A Raspberry Pi learns the time only after its
  start, which would look like a long silence.
- **The first sign causes a message.** So the whole way is tested when it is set up.

## Risks / Trade-offs

- [Power or internet is out for both machines] → no message; the instructions name services outside.
- [The message of the watchdog cannot be sent] → it is tried again every five minutes.
