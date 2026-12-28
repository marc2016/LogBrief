#!/usr/bin/env bash
# Tests install.sh in a copy, with a stand-in for docker that only notes how it is called.
# What was written is then read by LogBrief itself and, if it is there, by Docker Compose.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
real_docker="$(command -v docker || true)"
failures=0

mkdir "$work/bin"
cat > "$work/bin/docker" <<'SH'
#!/bin/sh
echo "$*" >> "$DOCKER_CALLS"
case "$*" in *"$DOCKER_FAILS"*) exit 1 ;; esac
SH
# Stands in for the download: takes the file from here, called as curl -fsSL <url> -o <file>.
cat > "$work/bin/curl" <<SH
#!/bin/sh
[ -z "\${CURL_FAILS:-}" ] || exit 22
cp "$root/\${2#https://raw.githubusercontent.com/marc2016/LogBrief/main/}" "\$4"
SH
chmod +x "$work/bin/docker" "$work/bin/curl"

check() {
  local name="$1"
  shift
  if "$@"; then echo "ok   $name"; else
    echo "FAIL $name"
    failures=$((failures + 1))
  fi
}
not() { ! "$@"; }

# A fresh copy without any settings.
fresh() {
  rm -rf "$work/copy"
  mkdir -p "$work/copy"
  cp -R "$root/install.sh" "$root/compose.yaml" "$root/.env.example" "$root/config.example.yaml" "$work/copy"
  mkdir "$work/copy/examples"
  cp -R "$root"/examples/* "$work/copy/examples"
  rm -f "$work"/copy/examples/*/.env "$work"/copy/examples/*/config.yaml
}

# install <keys and lines>: runs it with this input; $work/output has what it showed.
install() {
  : > "$work/calls"
  printf "$1" | PATH="$work/bin:$PATH" LC_ALL=C DOCKER_CALLS="$work/calls" \
    DOCKER_FAILS="${docker_fails:-nothing}" "$work/copy/install.sh" > "$work/output" 2>&1
}
called() { grep -qxF -- "$1" "$work/calls"; }
shown() { grep -qF -- "$1" "$work/output"; }
mode() { stat -c %a "$1" 2> /dev/null || stat -f %Lp "$1"; }

# Whether LogBrief accepts the files in a folder.
valid() {
  (cd "$1" && env -i PATH="$PATH" node --env-file=.env "$root/src/cli.ts" check -c config.yaml) > /dev/null
}
# value <folder> <name>: what the container gets, read by Docker Compose.
value() {
  (cd "$1" && docker compose config --format json) |
    node -e 'const s = JSON.parse(require("fs").readFileSync(0)).services.logbrief;
      console.log(s.environment[process.argv[1]].replaceAll("$$", "$"))' "$2"
}

ipfire="$work/copy/examples/ipfire"

echo "# Everything for IPFire, in German"
fresh
# Language 2, setup 1, Claude 1 + token, ntfy 2 + server + topic + token, time 1,
# Grafana password, address, web 1 + password
install '211tok-123\n2\nmy-topic\n\n1gra $"\\\\fana\n192.168.1.10\n1\n' || cat "$work/output"
check "LogBrief accepts the files" valid "$ipfire"
check "report in German" grep -q '^  language: de$' "$ipfire/config.yaml"
check "token" grep -qx 'CLAUDE_CODE_OAUTH_TOKEN=tok-123' "$ipfire/.env"
check "syslog only from the home network" grep -qx 'SYSLOG_BIND=192.168.1.10' "$ipfire/.env"
check "web interface in the home network" grep -qx 'WEB_BIND=192.168.1.10' "$ipfire/.env"
check "a password is generated" grep -Eqx 'WEB_PASSWORD=[0-9a-f]{16}' "$ipfire/.env"
check "and shown" shown "$(sed -n 's/^WEB_PASSWORD=//p' "$ipfire/.env")"
check "typed secrets are not shown" not shown tok-123
check ".env is private" [ "$(mode "$ipfire/.env")" = 600 ]
check "config.yaml can be read by the container" [ "$(mode "$ipfire/config.yaml")" = 644 ]
check "gets the images" called 'compose pull --policy missing'
check "checks" called 'compose run --rm --no-deps logbrief check'
check "starts" called 'compose up -d'
if [ -n "$real_docker" ] && docker compose version > /dev/null 2>&1; then
  check "Compose reads special characters back" [ "$(cd "$ipfire" && docker compose config --format json |
    node -p 'JSON.parse(require("fs").readFileSync(0)).services.grafana.environment.GF_SECURITY_ADMIN_PASSWORD.replaceAll("$$", "$")')" = 'gra $"\\fana' ]
fi

echo "# Changing one setting keeps the rest"
printf '# my own note\n' >> "$ipfire/config.yaml"
cp "$ipfire/.env" "$work/env.before"
# Language 1, settings 2, keep Claude and delivery, another time (invalid, then valid), keep web
install '12113' || true
check "stops when the input ends" shown Aborted
check "nothing is written before the end" grep -q "time: '07:00'" "$ipfire/config.yaml"
install '1211325:00\n06:15\n1' || cat "$work/output"
check "time" grep -qx "  time: '06:15'" "$ipfire/config.yaml"
check "own lines stay" grep -qx '# my own note' "$ipfire/config.yaml"
check "language stays" grep -q '^  language: de$' "$ipfire/config.yaml"
check ".env stays" cmp -s "$ipfire/.env" "$work/env.before"
check "still valid" valid "$ipfire"

echo "# A short password for the web interface"
install '121112192.168.1.10\nshort\nlong enough pw\n' || cat "$work/output"
check "asks again" shown 'at least 12 characters'
check "takes the longer one" [ "$(value "$ipfire" WEB_PASSWORD)" = 'long enough pw' ]

echo "# The other choices"
install '1\n' || cat "$work/output"
check "trial report" called 'compose run --rm logbrief run --dry-run'
install '1\033[A\n'
check "arrow keys, from the first to the last: quit" not called 'compose up -d'
install '13'
check "restart reads the configuration again" called 'compose rm -sf logbrief'
docker_fails=check
check "a wrong configuration is an error" not install '13'
check "and is not started" not called 'compose up -d'
docker_fails=''

echo "# Only LogBrief, by email, with a login at Loki"
fresh
# Language 1, setup 2, IPFire logs 1, Loki 1 (localhost, then an address), login 2,
# Claude 2 + key, email 3, time 1, web 2, start 2
install '1211http://localhost:3100\nhttp://192.168.1.5:3100\n2me\npa$s\n2key-1\n3smtp.example.org\n1a@example.org\nb@example.org\n\nmail pass\n122' || cat "$work/output"
copy="$work/copy"
check "LogBrief accepts the files" valid "$copy"
check "address of Loki" grep -qx "  url: 'http://192.168.1.5:3100'" "$copy/config.yaml"
check "email instead of ntfy" not grep -q 'ntfy' "$copy/config.yaml"
check "recipient" grep -qx "    to: \['b@example.org'\]" "$copy/config.yaml"
check "the next section stays" grep -qx 'web:' "$copy/config.yaml"
check "API key" grep -qx 'ANTHROPIC_API_KEY=key-1' "$copy/.env"
check "only from this machine" grep -qx 'WEB_BIND=127.0.0.1' "$copy/.env"
check "starts" called 'compose up -d'
if [ -n "$real_docker" ] && docker compose version > /dev/null 2>&1; then
  check "Compose reads the Loki password back" [ "$(value "$copy" LOKI_PASSWORD)" = 'pa$s' ]
fi

echo "# Other logs, by webhook"
fresh
install '1251http://loki.example:3100\n11tok\n4https://example.org/hook?a=1&b=2\n\n121' || cat "$work/output"
check "LogBrief accepts the files" valid "$copy"
check "waits for the queries to be adapted" not called 'compose up -d'

echo "# The examples for single services"
number=2
for example in nginx-proxy-manager pi-hole home-assistant; do
  fresh
  # Language 1, setup 2, the example, Loki 1, login 1, Claude 1 + token, not sent 5, time 1,
  # web 2, later 1
  install "12${number}1http://loki.example:3100\\n11tok\\n5121" || cat "$work/output"
  check "LogBrief accepts the files for $example" valid "$copy"
  check "its queries" cmp -s <(sed -n '/^queries:/,/^field_names:/p' "$copy/config.yaml") \
    <(sed -n '/^queries:/,/^field_names:/p' "$root/examples/$example/config.example.yaml")
  check "says how the logs get into Loki" shown "/examples/$example"
  number=$((number + 1))
done

echo "# By Pushover, then not at all"
fresh
app=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
user=uuuuuuuuuuuuuuuuuuuuuuuuuuuuuu
# Language 1, setup 2, other logs 5, Loki 1, login 1, Claude 1 + token, Pushover 1 + token +
# user key, time 1, web 2, later 1
install "1251http://loki.example:3100\\n11tok\\n1$app\\n$user\\n121" || cat "$work/output"
check "LogBrief accepts the files" valid "$copy"
check "Pushover" grep -qx '  pushover: {}' "$copy/config.yaml"
check "token of the application" grep -qx "PUSHOVER_TOKEN=$app" "$copy/.env"
check "user key" grep -qx "PUSHOVER_USER=$user" "$copy/.env"
check "neither is shown" not grep -qE "$app|$user" "$work/output"
# Settings 2, keep Loki, login and Claude, delivery 6, keep time and web
install '12111611' || cat "$work/output"
check "nothing is sent" grep -qx 'delivery: {}' "$copy/config.yaml"
check "still valid" valid "$copy"

echo "# The script alone, without the repository"
rm -rf "$copy"
mkdir "$copy"
cp "$root/install.sh" "$copy"
check "a failed download is an error" not env CURL_FAILS=1 bash -c "$(declare -f install); work='$work'; install '12'"
check "and leaves no half a file" [ -z "$(find "$copy" -type f ! -name install.sh)" ]
install '211tok-123\n2\nmy-topic\n\n1grafana\n192.168.1.10\n1\n' || cat "$work/output"
check "LogBrief accepts the files" valid "$ipfire"
check "everything that Compose mounts is there" [ -z "$(cd "$ipfire" &&
  sed -n 's/^ *- \(\.\/[^:]*\):.*/\1/p' compose.yaml | while read -r file; do [ -e "$file" ] || echo "$file"; done)" ]
echo '# adapted' >> "$ipfire/compose.yaml"
install '14' || cat "$work/output"
check "updating gets the newest image" called 'compose pull'
check "and starts it" called 'compose up -d'
check "adapted files stay" grep -qx '# adapted' "$ipfire/compose.yaml"

[ "$failures" -eq 0 ] || { echo "$failures failed"; exit 1; }
