<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/logo-dark.svg">
  <img src=".github/logo-light.svg" alt="" width="96">
</picture>

# LogBrief

A short report on your logs, every morning. LogBrief has Loki count what happened, compares
it with the last run, lets Claude say in plain words whether something has to be done, and
sends the result to your phone if you like.

```
LogBrief: Bitte ansehen

NEU: Freigabe von außen
! Protokoll TCP, Port 22, Ziel 192.168.1.31 (3×)

Seit gestern erreicht jemand von außen den SSH-Port von 192.168.1.31.

Was zu tun ist:
1. [Warnung] SSH ist von außen erreichbar
   → Prüfe in IPFire, ob du diese Weiterleitung angelegt hast.

Zahlen, 25.12., 07:00 – 26.12., 07:00

Von außen geblockt: 48.211 (vorher: 38.400)
…
```

It works with any logs in Loki. For the firewall IPFire there is a complete example.

- [`examples/ipfire/`](examples/ipfire/): from the syslog of the firewall to the report, with
  Loki, Alloy and a Grafana dashboard
- [`examples/nginx-proxy-manager/`](examples/nginx-proxy-manager/): who reached which service
  through the reverse proxy, also if it runs on another machine
- [`examples/logins/`](examples/logins/): failed logins to Nextcloud and by SSH, with a message at
  once when they pile up
- [`examples/pi-hole/`](examples/pi-hole/): which devices ask, what is blocked, and what Pi-hole
  complains about
- [`examples/home-assistant/`](examples/home-assistant/): refused logins, banned addresses and
  errors
- [`watchdog/`](watchdog/): a message when LogBrief itself is down, from another
  machine
- [`examples/generic/`](examples/generic/): a start for other logs

## How it works

1. At the set time (default: daily at 7:00, the last 24 hours), Loki counts the lines of each
   configured query and lists the most frequent values.
2. Known devices are left out. What was not there before is marked as new.
3. IP addresses are replaced by placeholders.
4. Claude Code (`claude -p`) rates this summary.
5. The addresses are put back, and the report is saved and, if you set that up, sent.

If Loki is empty or cannot be reached, you get a message about that. With `watch` it comes
within the day: LogBrief then checks every few minutes whether logs still arrive, and tells you
when they stop and when they are back. If Claude fails, the
report comes without a rating.

That LogBrief itself or its machine is down, it cannot tell. For that there is a
[watchdog](watchdog/) for another machine, such as a Raspberry Pi.

What is new in a count set to `new: alert`, such as a port that can be reached from the outside
for the first time, does not wait for the next morning: the same checks send it at once. Claude
is not asked for that; the next daily report has it again, with the rating.

The same goes for a count with a `burst`, when many lines with the same values come within a short
time, such as failed logins from one address.

### Weekly report

Every Monday a weekly report follows the daily one. It shows what the comparison with the day
before cannot: numbers that grow slowly. For each query it has the lines per day of the last seven
days next to those of the week before, and lists up to five values per count that rose, for example
a service with more errors every day.

- **More** means at least half as much again per day, and more than chance. **Rising over the week**
  means that it goes up from day to day; a single peak does not count.
- Days without logs are left out of the averages, and so are the days next to them. If fewer than three days of a week have logs, for example because
  Loki keeps only a few days, there is no comparison with the week before.
- Counts with `new: ignore` are listed only with values that were there the week before.
- Loki counts each of the 14 days for it, and Claude rates it like a daily report.

`schedule.weekly` sets another day or turns it `off`. To see one right away:
`docker compose exec logbrief logbrief run --weekly --dry-run`, without `--dry-run` it is also
kept and sent.

## Getting started

You need Docker, a Loki with logs in it, and a Claude subscription or an API key.

```bash
mkdir logbrief && cd logbrief
curl -fsSLO https://raw.githubusercontent.com/marc2016/LogBrief/main/install.sh
bash install.sh
```

The script asks for everything in a menu, in German or English, writes `.env` and
`config.yaml`, and starts LogBrief with Docker Compose. It sets up either everything
for IPFire (with Loki, Alloy and Grafana) or LogBrief alone next to a Loki that already runs, with
the queries of one of the examples.
If Docker is missing on Linux, it offers to install it. Run it again to see a trial report, to
change settings or to update.

You need a token from `claude setup-token`, made on a machine with Claude Code, or an API key.

The image is `ghcr.io/marc2016/logbrief`, for amd64 and arm64. `latest` is the newest version;
every version also has the full ID of its commit as a tag, to go back to it. Claude Code may
not be passed on, so it is not in the image: at the first start LogBrief downloads it (about
320 MB unpacked) from Anthropic's npm package, compares its checksum and keeps it in `/data`.

### By hand

```bash
mkdir logbrief && cd logbrief
from=https://raw.githubusercontent.com/marc2016/LogBrief/main
curl -fsSL $from/compose.yaml -o compose.yaml
curl -fsSL $from/config.example.yaml -o config.yaml
curl -fsSL $from/.env.example -o .env && chmod 600 .env
```

For one of the examples, take its `config.example.yaml` as `config.yaml`.

1. Create a token with `claude setup-token` on a machine with Claude Code and put it into
   `.env` as `CLAUDE_CODE_OAUTH_TOKEN`. Or put an API key there as `ANTHROPIC_API_KEY`.
2. If you want the report sent to you, choose how under `delivery` in `config.yaml`. For
   Pushover, [create an application](https://pushover.net/apps/build), put its token into `.env`
   as `PUSHOVER_TOKEN` and your user key as `PUSHOVER_USER`. It gets a short version; for a link
   to the full report, set `link` to the address of the web interface. For ntfy, think of a topic that
   cannot be guessed, put it there as `NTFY_TOPIC` and subscribe to it in the ntfy app. Without
   any, the reports are only in the web interface.
3. Adapt `config.yaml`: the address of Loki, and queries for logs without a template. Inside the container,
   `localhost` is the container itself, so use the name or address of the machine.
4. Check it, try it and start it:

   ```bash
   docker compose run --rm logbrief check
   docker compose run --rm logbrief run --dry-run   # shows the report, sends nothing
   docker compose up -d
   ```

The button in the web interface or `docker compose exec logbrief logbrief run` makes and sends a
report at once.
`docker compose pull && docker compose up -d` updates.

## Configuration

[`config.example.yaml`](config.example.yaml) explains every setting. In short:

| Section        | What it sets                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| `source`       | Address of Loki, and lines that must always exist (`heartbeat`)                                      |
| `templates`    | Which of the queries that LogBrief brings along are used (`detect`, `off`)                           |
| `queries`      | Your own LogQL queries, the fields in them (`regex` or `logfmt`), what to count                      |
| `field_names`  | What the fields are called in the report                                                             |
| `schedule`     | Time, period and time zone, and the day of the weekly report (`weekly`)                              |
| `watch`        | Checks during the day: how often, `alerts`, missing logs (`silence`), `quiet` hours                  |
| `compare`      | For how many days something counts as seen                                                           |
| `known`        | Devices and addresses that are not reported                                                          |
| `services`     | The service behind a domain, where it is not recognised                                              |
| `privacy`      | Which IP addresses Claude does not see: `all`, `public`, `private`, `none` or a list                 |
| `origin`       | Country and provider next to public addresses (`enabled`), also for Claude (`claude`)                |
| `blocklist`    | Marking addresses that are known for attacks (`enabled`)                                             |
| `own`          | Finding and marking your own public address (`detect`), further ones (`addresses`)                   |
| `certificates` | Warning before certificates expire (`days`), which ones (`detect`, `domains`), the proxy (`connect`) |
| `claude`       | Model, language of the report (`de`, `en`), hints about your network, question limit                 |
| `delivery`     | `pushover`, `ntfy`, `email`, `webhook` and `file`, all optional                                      |
| `web`          | The web interface                                                                                    |
| `storage`      | Where reports are kept and for how long                                                              |

`new: alert` on a count is what puts new values at the very top and sends them
within minutes (`watch.alerts: false` turns that off). It works from the second day on, after a
first daily report to compare with. With `new_by`, only some of the fields decide what is new, and
`remember_days` on a count remembers its values for longer. That is decided by comparing
the numbers, not by Claude.

`burst: { lines: 10, within: 10m }` on a count sends a message as soon as so many lines with the
same values, such as the same address, come within that time. It needs no earlier report. What goes
on is sent again after a day. `watch.alerts: false` turns that off as well.

`watch.quiet` keeps the night quiet. From 22:00 to 07:00, in the time zone of `schedule`, only what
the queries named under `urgent` find is sent at once. By default these are the ones of IPFire for
new openings to the outside and for your own devices that behave like infected ones. Everything
else is in the daily report. If that does not come within an hour after the quiet hours, one
message has it instead. When logs stop arriving, the message always comes at once, because LogBrief
would then not notice anything urgent either. `enabled: false` turns the quiet hours off.

`private: [user]` on a query keeps the values of these fields from Claude, which gets placeholders
such as `NAME-1`. It then applies to fields of that name in all queries. The finished report has the
values.

`steps` on a query names instructions that the report shows for what stands out: where to look in the
web interface of IPFire, and which rule to check or change. LogBrief changes nothing there itself.
The IPFire example has them already. For what is new, they name the address and port; Claude can add
them to a finding, but not change their text. The menus are called as in IPFire, in the language of
the report.

| `steps`                 | For queries about                         | Fields it can name           |
| ----------------------- | ----------------------------------------- | ---------------------------- |
| `ipfire-forward`        | Port forwardings                          | `dst`, `dpt`, `proto`        |
| `ipfire-access`         | Access to the firewall itself             | `dpt`, `proto`               |
| `ipfire-blocked-device` | Own devices that were blocked             | `src`, `dst`, `dpt`, `proto` |
| `ipfire-ips`            | Alerts of the intrusion prevention system | `signature`                  |
| `ipfire-ips-device`     | Such alerts about own devices             | `src`, `signature`           |
| `ipfire-device`         | Devices that got an address               | `device`, `ip`, `mac`        |

Secrets are in `.env`, never in `config.yaml`; [`.env.example`](.env.example) lists them. Both
can also be set in the web interface.

### Templates

LogBrief brings along the queries of its [examples](examples/), except the generic one. It looks in
Loki at the start and once an hour for logs with the labels that the example gives them. If there
were lines within the last seven days, the queries are used from then on, and an update of LogBrief
updates them as well. The page "Queries" of the settings shows what was found. Each query can go to
the report and Claude, only to the report, or nowhere; in `config.yaml`:

```yaml
templates:
  detect: true # false: only the queries below
  off: [npm-streams, pi-hole] # queries, or whole examples by their folder
  without_claude: [blocked]
```

- A query of your own goes before a template with the same name or the same `logql`. If it is an
  unchanged copy of the template, the template replaces it, so that it stays up to date.
- Claude also gets the hints of the examples that are used, after your own.
- Firewalls see thousands of addresses. Raise `source.max_series` and `max_query_series` in Loki,
  as [the IPFire example](examples/ipfire/) does.
- For logs with other labels, copy the queries and adapt them.

### Country and provider

Next to public addresses, the report and the web interface show the country and the provider,
for example `203.0.113.7 [Deutschland, Example GmbH]`. LogBrief looks them up itself, in two public
lists that are part of the image. Once they are older than a week, it downloads newer ones from
GitHub (about 20 MB, kept in `/data`); where that is not possible, those of the image stay in use.
Nobody is told which addresses you look up. The lists come from
[ip-location-db](https://github.com/sapics/ip-location-db) and are in the public domain.

The country is an estimate, and with a VPN it is that of the VPN. Claude gets neither, unless you
set `origin.claude: true`; the address itself stays hidden then as well.
`origin.enabled: false` turns all of it off.

### Known attackers

Public addresses that are known for attacks are marked with `auf Angreiferliste` or
`on a blocklist` in reports, messages, logs and on the map. The report also names in a place of its
own which of them got through to a service: these are the queries that the [map](#map) knows as
`reached`.

The list is [IPsum](https://github.com/stamparm/ipsum) (public domain), with the addresses that are
on at least three of more than 30 public lists. LogBrief searches it itself and tells nobody which
addresses you look up. It comes with the image and is renewed from GitHub once a day. If that is not
possible for 14 days, nothing is marked any more, because addresses change hands; the start page then
says so.

- A mark is a hint, no proof. Harmless scanners of research projects are on the list as well, and
  somebody may have got the address of an earlier attacker.
- There are only IPv4 addresses on it.
- Marks alone cause no message during the day and do not change the status of a report. Scanners
  reach every public service many times a day.
- Claude is told that a placeholder stands for a listed address, but not the address.
- `blocklist.enabled: false` turns it off.

### Conspicuous devices

LogBrief can learn whom each of your devices talks to, and put into the daily report at the top:

- a device that contacts a **country that is new for it**, and
- a device that begins to call the same server **at a fixed interval**, as a camera that calls home
  does, or malicious software.

That needs outgoing connections in the logs. The example for [IPFire](examples/ipfire#outgoing-connections)
has the query, but IPFire only logs them once you add a firewall rule for it. For other logs, say
what the fields mean:

```yaml
queries:
  - name: outgoing
    # ...
    outgoing: { device: src, server: dst, service: [proto, dpt] }
```

A device is learned for a week first. The fixed intervals it has by then are listed once as existing;
many are harmless, since smart devices stay in touch with the servers of their maker. Computers and
phones contact new countries all the time, so after three days with new ones, a device is left alone
for up to a month. An interval is at least 20 calls over three hours; software that varies it on
purpose is not found. The country is an estimate, and it needs `origin.enabled`. What was learned is
in `/data/devices.json`.

### Your own address

Devices at home that open a service by its public name turn up in the logs with the public address
of your own connection. The report and the web interface show `eigene Adresse` or `own address`
next to it. Claude is told as well which placeholder stands for it, but not the address.

To find it out, LogBrief asks [api.ipify.org](https://www.ipify.org) at the start, once an hour and
with each report. That service learns your address, but nothing from your logs; it states that it
logs no visitors. If your provider changes the address, the earlier one stays marked in the logs of
its time. The addresses are kept in `/data/own-addresses.json`.

- LogBrief has to go online through the same connection. Behind a VPN it finds the address of the VPN.
- Only IPv4 is found. With IPv6 each device has its own address, so enter your network under
  `own.addresses`, for example `2001:db8:1::/56`.
- `own.detect: false` turns the question off. Addresses under `own.addresses` are still marked.

### Certificates

Each daily report names the certificates of your web services that expire within 14 days
(`certificates.days`) or have expired. They are usually renewed 30 days before, so a warning means
that this failed. Nothing has to be set for services behind the
[Nginx Proxy Manager](examples/nginx-proxy-manager/): LogBrief takes the domains from its logs, and
with a query of your own from the field that `connections` names as `to`. The page "Certificates" of
the settings lists what was checked and until when it is valid.

- LogBrief only makes a TLS handshake on port 443, once per report, and sends no request.
- Visitors can put any name into the logs. For names from there, LogBrief therefore connects only to
  your [own public address](#your-own-address) and to internal ones. What has no certificate there is
  not reported, only shown on that page.
- If your router does not let devices at home reach the public address, enter that of the proxy under
  `certificates.connect`. LogBrief must be able to reach it on port 443.
- Add other services under `certificates.domains`, with a port if it is not 443. If one of them cannot
  be checked, the report says so.
- Certificates with a short lifetime are reported once less than a third of it is left.
- Claude does not get these warnings.
- `certificates.enabled: false` turns it off.

## Web interface

With `web` in the configuration there is a small web interface on port 8080: the last report
with what has to be done, all older ones, and the logs with their fields as columns. It has the
look of [shadcn/ui](https://ui.shadcn.com), follows the light or dark theme of your device and
works on a phone.

Graphs show for each query of a report when its lines came, and its total next to those of the
last 30 days. On the logs page, a graph counts all lines that match the search, not only the ones
listed. Point at a column or tap it for its number, or open the table below the graph. Reports
from before there were graphs only take part in the comparison.

A weekly report has the days of both weeks in one graph. The start page links to it for a day,
afterwards it is among the reports.

The button on the start page makes a report at once and sends it like the daily one, which still
comes at its time. Each one uses some of your Claude subscription or API credit. Without a
password, everybody who can open the page can also press the button.

At first it can be reached only from the machine itself. For the home network, set in `.env`
`WEB_BIND` to the address of the machine and `WEB_PASSWORD` to a password with at least 12
characters. It is not made for the internet.

After ten different wrong passwords from an address, LogBrief looks at only one more every ten
seconds, and its log names the address. Behind a reverse proxy or in some Docker networks, all
devices share one address, so somebody else's attempts can keep you out for that time. Without a password, the pages
open only by IP address or by a name of the home network such as `core` or `core.lan`.

### Questions to Claude

Below what has to be done, every report has a field to ask Claude about it, such as "What was that
at three o'clock last night?". The answer appears there and is kept with the report, and a further
question can refer to it.

For that, Claude gets the summary of the report and the same counts once more by the hour, which
LogBrief reads from Loki at that moment. With periods of more than two days the sections are longer.
Claude still gets no log lines, so it can say who came when and how often, but not what exactly a
line said. If Loki no longer has the time of an older report, the summary has to do.

Each question uses some of your Claude subscription or API credit. LogBrief takes 20 within 24
hours; `claude.questions_per_day` changes that, and 0 turns questions off. Without a password,
everybody who can open the page can also ask. Queries and values that Claude does not get for the
report (`claude: false`, `without_claude`, `private`) are kept from it here as well.

### Wrong ratings

Claude can be wrong. With a password, there is a link below the rating of a report and below each
finding to say so: too serious, too harmless or not true, and in a sentence what is right instead.

- The page of all reports then shows in how many of them you marked something, and leads to the list
  of your corrections. What you do not mark counts as right, so the real share may be higher.
- With each rating, Claude gets your newest 30 corrections and is told not to repeat the mistake. A
  correction only advises Claude: what is new is still reported, and nothing is left out of the
  counts. For that, mark the device as known.
- Claude gets what it wrote then and your note. IP addresses and values of `private` fields are
  replaced in both, as in the summary. Other names in your note are not.
- Corrections are kept in `/data/corrections.json`, also after their report is removed.

### Addresses

Tap an IP address in a report, in the logs or on the map to see everything about it on one page:
country and provider, its first and last line, how often each query found it and when, the services
it reached, and what the firewall or the intrusion prevention said about it. Own devices have such
a page as well, and known ones are not left out there.

The page looks back 7 days, or 24 hours or 30 days if you choose so. It can only show what Loki
still has; the example for IPFire keeps 31 days. It finds the address where it is a field of a
query, not in the rest of a line.

### Map

The map shows who connected from where to which service in the last 24 hours, in three views: a
globe, a flow through the firewall and a net of single addresses. Play the day, pick an hour, or
tap a country, a service or an address to see only its connections. The table below has the same
numbers.

The queries of the examples for [Nginx Proxy Manager](examples/nginx-proxy-manager) and
[IPFire](examples/ipfire) work by themselves. For others, say what their fields mean:

```yaml
queries:
  - name: web
    # ...
    connections: { from: client, to: host, kind: reached } # reached, refused or blocked
```

`to` is not needed with `blocked`, and `connections: false` leaves a query out. Places are only as
exact as the country, and your home is drawn in the country of `schedule.timezone`.

If many lines count as "too many to look up each one", raise `max_query_series` in Loki and
`source.max_series`: with 20,000, the map knows at least 2,000 addresses of every hour.

### Services

Domains of well-known services, such as `nextcloud.example.org` or `ha.example.org`, have the name
and logo of the service next to them. The domain alone decides; LogBrief does not connect to the
service. Where the domain says nothing or something wrong, set the service in the settings under
"Services" or in `config.yaml`:

```yaml
services:
  cloud.example.org: Nextcloud
  photos.example.org: Our photos # any name; without a logo it gets its first letter
  www.example.org: '-' # no service
  tv.example.org: { name: TV, logo: http://192.168.1.10/logo.png } # an own logo
```

An own logo is the address of a PNG, JPEG, WebP, AVIF, GIF, ICO or SVG file of at most 1 MB, at home
or on the internet. LogBrief downloads it once, keeps it in `/data/logos` and serves it itself. In
the settings it says at once if that does not work, and saving there again renews the logo. The
address of a file on GitHub works as it is in the browser (`github.com/…/blob/…`).

All other logos are part of LogBrief, so nobody else learns which services you run. They come from
[Simple Icons](https://simpleicons.org) (CC0) and are trademarks of their owners, shown only to
name the service. LogBrief is not connected to any of them.

### Known devices

With a password, the crossed-out bell next to a value in a report or in the logs marks it as known.
You choose which of the values have to match, such as only the address or the address with its port,
and for which queries. From the next report on, such lines are left out, as with `known` in
`config.yaml`, and there are no instant messages about them either.

The settings list everything known under "Known devices", where each entry can be removed again.
After the first change there, that list goes before the one in `config.yaml`, like all settings.

### Settings

With a password, the gear leads to the settings: delivery, Claude, time, monitoring, known
devices, services, privacy, queries and Loki, together with their credentials. A change is checked like the
files and applies at once.

- What you set there is kept in `/data/settings.json` and **goes before `config.yaml` and
  `.env`**. Only what differs from the files is kept, and each page can be put back to them.
  `logbrief check` names what the web interface sets.
- Each way of delivery has a button that saves and sends a test message at once. The page then says
  whether the service took it, or why not.
- One button takes over the credentials from `.env`, including `WEB_PASSWORD`. LogBrief then no
  longer needs them there. The `compose.yaml` of this repository still reads `WEB_BIND` from that
  file, so leave the file there, or take `env_file` out of an own Compose file.
- With `WEB_PASSWORD` alone in `.env`, LogBrief starts and waits until the rest is entered.
- `config.yaml` is still needed as the base. The port, the data directory and delivery to files
  can only be set there.
- Credentials are never shown. If you change the address of Loki, ntfy, the mail server or the
  webhook, enter their password or token again; it is not sent to another address by itself.
  Without HTTPS they cross your network unencrypted when you save.
- If you forget the password, look it up:
  `docker compose exec logbrief grep WEB_PASSWORD /data/settings.json`. Whoever gets the data
  volume or a backup of it has the credentials, as with `.env`.

## Security

- **Log lines are untrusted.** Anybody who can reach a logged service can write text into
  your logs. LogBrief cleans it and never lets it decide what is reported. In sent reports it
  disables links (`hxxps://…`). A bare domain stays, because it may be one of your own services,
  and some apps make a link of it. The field `report` for a webhook has the values as they are.
- **Claude gets only counts** and the values counted by, no log lines. For questions these are
  also counts by the hour, and for ratings your corrections of earlier ones. Claude Code runs without tools, files and settings and without your other secrets. It has to reach the
  internet, so the container is not cut off from the home network; but without tools Claude
  cannot open connections. If you want to enforce it, allow the container only Loki, your
  delivery, `api.anthropic.com`, to get Claude Code `registry.npmjs.org`, for your
  own address `api.ipify.org`, and for country and provider `github.com` and
  `release-assets.githubusercontent.com` in your firewall.
- Only IP addresses and fields under `private` are replaced. Other host and user names go to Claude
  if you count by them.
- **The finished report has the real addresses.** On the public ntfy.sh everybody who knows
  the topic can read it. An own ntfy server or `NTFY_TOKEN` is better.
  Pushover gets only the status, how many things there are, and a link, but no addresses, names or
  texts by Claude. The link has the address under `link`. With `full: true`, Pushover gets the
  report as readable text.
- CI builds the image anew every week, for the updates of its base. They reach you with
  `docker compose pull` and `docker compose up -d`.
- The container runs without root, with a read-only file system. Loki is only read.

- **Only the map has scripts**, all other pages forbid them. The map runs only files of LogBrief,
  which may not reach other servers and never treat texts from logs as HTML.

## Development

Node.js runs the TypeScript directly; there is no build step.

```bash
npm ci
npm run check                                       # formatting, types and tests
LOKI_TEST_URL=http://localhost:3100 npm test        # also against a real Loki
docker build -t logbrief . && scripts/smoke-test.sh logbrief
```

`npm run css` and `npm run map` write the style sheet and the parts of the map that come from others.

With `docker build -t ghcr.io/marc2016/logbrief .`, Docker Compose uses your own image. CI
publishes the image after every push to `main`.

How work is organised is in [AGENTS.md](AGENTS.md).
