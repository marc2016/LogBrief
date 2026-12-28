# A watchdog for LogBrief

Without a report in the morning, is all quiet, or is LogBrief down? This small service on another
machine, such as a Raspberry Pi, sends you a message when LogBrief falls silent.

LogBrief gives it a sign of life every five minutes. A message comes when there was none for an
hour, and another one when LogBrief is back. The signs stop

- when LogBrief, its machine or the network between the two is down,
- when a report was due and could not be sent on any way, until one arrives again,
- while LogBrief waits for missing credentials.

The connection always goes from LogBrief to the watchdog. If the watchdog is in a DMZ, the
firewall therefore needs no opening into the home network. By default, IPFire lets green reach
orange, and orange the internet, which is all that is needed
([default rules](https://www.ipfire.org/docs/configuration/firewall/default-policy)).

## Setting it up

1. **On the other machine**, put [`compose.yaml`](compose.yaml) and [`.env.example`](.env.example)
   as `.env` into a folder of their own:

   ```bash
   mkdir logbrief-watchdog && cd logbrief-watchdog
   from=https://raw.githubusercontent.com/marc2016/LogBrief/main/watchdog
   curl -fsSL "$from/compose.yaml" -o compose.yaml
   curl -fsSL "$from/.env.example" -o .env
   chmod 600 .env
   sed -i "s/^WATCHDOG_TOKEN=.*/WATCHDOG_TOKEN=$(openssl rand -hex 16)/" .env
   ```

2. Enter in `.env` the address of the machine and a way for the messages, then start it:

   ```bash
   docker compose up -d
   docker compose logs
   ```

3. **In LogBrief**, open the settings, "Monitoring", and enter the address of the watchdog, with the
   token at its end: `http://192.168.2.10:3103/<WATCHDOG_TOKEN>`. Without the web interface, set it
   as `WATCHDOG_URL` in `.env`.

Within a minute the watchdog sends the message that it is on guard. If none comes, `docker compose
logs` on both machines says why. To try it, stop LogBrief for longer than `WATCHDOG_AFTER`.

## Good to know

- If the power or the internet is out for both machines, no message can come. The watchdog sends it
  as soon as the internet is back, if LogBrief is still silent then.
- For Pushover, an own application with its own token is best: its name shows where a message is
  from, and the machine in the DMZ does not have the token of LogBrief.
- Do not publish the port on the internet or in the reverse proxy.
- The token crosses your network unencrypted. Whoever reads it can only feign signs of life.
- The machine needs a 64-bit system (amd64 or arm64). `docker compose pull && docker compose up -d`
  updates.
- `WATCHDOG_URL` may also be the address of a service that waits for regular calls, such as
  [Healthchecks](https://healthchecks.io) or a push monitor of Uptime Kuma. LogBrief only opens the
  address. A service outside your home also notices when your power or internet is out.
