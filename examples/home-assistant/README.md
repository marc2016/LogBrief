# Home Assistant

Refused logins, banned addresses and errors: from the log of
[Home Assistant](https://www.home-assistant.io) to the report. A refused login from an address that
was not there before is sent at once.

```
machine with Home Assistant        machine with Loki
log ──▶ Alloy ──────port 3502─────▶ Alloy ──▶ Loki ──▶ LogBrief
```

The Alloy next to Loki only takes lines, and files all of them under `job="homeassistant"`. So the
port of Loki, which hands out all logs without a password, stays closed. Both can also run on the
same machine.

## Setting it up

You need Loki, Alloy and LogBrief on one machine, for example from
[the IPFire example](../ipfire/).

1. **On the machine with Loki**, add [`receiver.alloy`](receiver.alloy) to the end of
   `config.alloy`. The address of Loki in it must be the one that is already used there. Open
   the port in `compose.yaml` for the service `alloy`, bound to the address of the machine:

   ```yaml
   ports:
     - '192.168.1.10:3502:3502'
   ```

   Then `docker compose up -d alloy && docker compose restart alloy`.

2. **Deliver the log.** That depends on how Home Assistant is installed:
   - **Container:** put [`compose.yaml`](compose.yaml), [`config.alloy`](config.alloy) and
     [`.env.example`](.env.example) as `.env` into a folder of their own on that machine, adapt
     `.env`, and start it with `docker compose up -d`. Alloy needs a 64-bit system.
   - **Home Assistant OS:** since 2025.11 it no longer writes the file. An app that sends the system
     log to Loki does it instead, such as
     [this one with Alloy](https://community.home-assistant.io/t/grafana-alloy-app-add-on-ship-haos-logs-to-loki-promtail-replacement/989301).
     It comes from the community and reads all logs of the system, so decide for yourself whether you
     trust it. As the address of Loki, enter
     `http://192.168.1.10:3502/loki/api/v1/push`. The receiver keeps only the lines with the label
     `container_name="homeassistant"`. This way has been tried only with imitated lines, not with
     the app.
3. **In LogBrief** there is nothing to do: within an hour it finds the logs and uses the queries of
   [`config.example.yaml`](config.example.yaml) by itself. The page "Queries" of the settings has a
   button to look at once.
4. See whether it works, without sending anything:

   ```bash
   docker compose run --rm logbrief run --dry-run
   ```

## Good to know

- **Behind a reverse proxy**, Home Assistant sees the address of the visitor only with
  `use_x_forwarded_for` and `trusted_proxies` under `http` in its `configuration.yaml`.
- Addresses are banned only with `ip_ban_enabled: true` and `login_attempts_threshold` there.
- Successful logins are not in the log.
- An own device with an expired login is refused as well. If you know it, enter it under `known`.
- The log is empty while all is well. So do not use it as the `heartbeat`.
- The collector can read the whole configuration folder, because Home Assistant starts a new file
  each time. Its configuration reads only the log.
