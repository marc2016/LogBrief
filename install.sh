#!/usr/bin/env bash
# Sets LogBrief up with a menu and starts it with Docker Compose:
#
#   bash install.sh
#
# Asks for the settings, writes .env and config.yaml, gets the image and starts it. Run it
# again to change settings, to see a trial report or to update. No settings are written
# before all questions are answered. The script is enough alone: it gets the other files. Works with Bash 3.2, which macOS brings along.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source=https://raw.githubusercontent.com/marc2016/LogBrief/main
examples=https://github.com/marc2016/LogBrief/tree/main/examples
compose_docs=https://docs.docker.com/compose/install/
lang=en
docker=(docker)

# --- Output ---------------------------------------------------------------------------

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  bold=$'\033[1m' green=$'\033[32m' red=$'\033[31m' reset=$'\033[0m'
else
  bold='' green='' red='' reset=''
fi

# Prints the first text in German, the second in English.
t() { if [ "$lang" = de ]; then printf '%s' "$1"; else printf '%s' "$2"; fi; }
say() { printf '%s\n' "$(t "$1" "$2")"; }
heading() { printf '\n%s%s%s\n' "$bold" "$(t "$1" "$2")" "$reset"; }
done_() { printf '%s✓%s %s\n' "$green" "$reset" "$(t "$1" "$2")"; }
problem() { printf '%s✗ %s%s\n' "$red" "$(t "$1" "$2")" "$reset" >&2; }
fail() { problem "$1" "$2"; exit 1; }
aborted() { printf '\n'; fail 'Abgebrochen.' 'Aborted.'; }

# --- Questions ------------------------------------------------------------------------

# menu <title> <key> <label> [<key> <label> …]: sets $choice to the key that was chosen,
# with the arrow keys and Enter or with its number. The first one is the default.
menu() {
  local title="$1" keys=() labels=() at=0 i key rest
  shift
  while [ $# -gt 0 ]; do keys+=("$1"); labels+=("$2"); shift 2; done
  local count=${#keys[@]}
  printf '\n%s%s%s\n' "$bold" "$title" "$reset"
  while :; do
    for ((i = 0; i < count; i++)); do
      if [ "$i" -eq "$at" ]; then printf '%s❯ %d) %s%s\n' "$green" $((i + 1)) "${labels[i]}" "$reset"
      else printf '  %d) %s\n' $((i + 1)) "${labels[i]}"; fi
    done
    IFS= read -rsn1 key || aborted
    case "$key" in
      '') break ;;
      $'\033')
        rest=''
        IFS= read -rsn2 -t 1 rest || true
        case "$rest" in
          '[A' | 'OA') at=$(((at + count - 1) % count)) ;;
          '[B' | 'OB') at=$(((at + 1) % count)) ;;
        esac ;;
      [1-9]) if [ "$key" -le "$count" ]; then at=$((key - 1)); break; fi ;;
    esac
    # Back to the first line, to draw the list again.
    if [ -t 1 ]; then printf '\033[%dA\033[J' "$count"; fi
  done
  choice="${keys[at]}"
  printf '%s→ %s%s\n' "$green" "${labels[at]}" "$reset"
}

# ask <question> <default> <regular expression> <hint if it does not match>: sets $answer.
ask() {
  while :; do
    if [ -n "$2" ]; then printf '%s [%s]: ' "$1" "$2"; else printf '%s: ' "$1"; fi
    IFS= read -r answer || aborted
    answer="${answer:-$2}"
    if [[ "$answer" =~ $3 ]]; then return; fi
    problem "$4" "$4"
  done
}

# ask_secret <question> [optional]: like ask, but without showing what is typed.
ask_secret() {
  while :; do
    printf '%s: ' "$1"
    IFS= read -rs answer || aborted
    printf '\n'
    # Spaces and line ends around it come from copying.
    answer="${answer#"${answer%%[![:space:]]*}"}"
    answer="${answer%"${answer##*[![:space:]]}"}"
    if [ -n "$answer" ] || [ "${2:-}" = optional ]; then return; fi
    problem 'Bitte etwas eingeben.' 'Please enter something.'
  done
}

# What the script needs besides itself, when it was downloaded alone.
files=(
  .env.example compose.yaml config.example.yaml
  examples/{generic,home-assistant,nginx-proxy-manager,pi-hole}/config.example.yaml
  examples/ipfire/{.env.example,compose.yaml,config.alloy,config.example.yaml,loki.yaml}
  examples/ipfire/grafana/dashboards/ipfire.json
  examples/ipfire/grafana/provisioning/{dashboards/dashboards,datasources/loki}.yaml
)

# Downloads the files that are missing. Those that are there may have been adapted.
get_files() {
  local file started=false
  for file in "${files[@]}"; do
    [ ! -f "$root/$file" ] || continue
    if ! $started; then
      started=true
      say "Weitere Dateien werden nach $root geladen." "Downloading further files to $root."
    fi
    mkdir -p "$(dirname "$root/$file")"
    if ! curl -fsSL "$source/$file" -o "$root/$file.tmp"; then
      rm -f "$root/$file.tmp"
      fail "$file konnte nicht geladen werden." "$file could not be downloaded."
    fi
    mv "$root/$file.tmp" "$root/$file"
  done
}

random() { od -An -v -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

# --- Files ----------------------------------------------------------------------------

# Replaces a file with what comes in, at once and with the given rights.
replace_file() {
  local file="$1" mode="$2"
  (umask 077 && cat > "$file.tmp")
  chmod "$mode" "$file.tmp"
  mv "$file.tmp" "$file"
}

# Whether .env has a value for this name.
has() { [ -f "$dir/.env" ] && grep -Eq "^$1=[\"']?[^\"' ]" "$dir/.env"; }

# Remembers a value for .env; written by write_files.
env_names=()
env_values=()
set_env() { env_names+=("$1"); env_values+=("$2"); }

# Writes one value, quoted so that Docker Compose reads back exactly the same.
write_env() {
  local value="$2"
  if ! [[ "$value" =~ ^[A-Za-z0-9_./:@%+=-]*$ ]]; then
    value="${value//\\/\\\\}"
    value="${value//\"/\\\"}"
    value="${value//\$/\\\$}"
    value="\"$value\""
  fi
  local new
  new="$(NAME="$1" VALUE="$value" awk '
    index($0, ENVIRON["NAME"] "=") == 1 { if (!done) print ENVIRON["NAME"] "=" ENVIRON["VALUE"]; done = 1; next }
    { print }
    END { if (!done) print ENVIRON["NAME"] "=" ENVIRON["VALUE"] }' "$dir/.env")"
  printf '%s\n' "$new" | replace_file "$dir/.env" 600
}

# set_yaml <section> <key> <value>: changes a setting that config.yaml already has.
set_yaml() {
  local new
  if new="$(SECTION="$1" KEY="$2" VALUE="$3" awk '
    /^[^ #]/ { inside = index($0, ENVIRON["SECTION"] ":") == 1 }
    inside && !done && index($0, "  " ENVIRON["KEY"] ":") == 1 {
      print "  " ENVIRON["KEY"] ": " ENVIRON["VALUE"]; done = 1; next }
    { print }
    END { exit !done }' "$dir/config.yaml")"; then
    printf '%s\n' "$new" | replace_file "$dir/config.yaml" 644
  else
    problem "Bitte in $dir/config.yaml selbst eintragen: $1.$2: $3" \
      "Please set it yourself in $dir/config.yaml: $1.$2: $3"
  fi
}

# Replaces the whole section delivery of config.yaml.
set_delivery() {
  local new
  new="$(BLOCK="$1" awk '
    /^delivery:/ { print ENVIRON["BLOCK"] "\n"; inside = done = 1; next }
    inside && /^[^ ]/ { inside = 0 }
    !inside { print }
    END { if (!done) print "\n" ENVIRON["BLOCK"] }' "$dir/config.yaml")"
  printf '%s\n' "$new" | replace_file "$dir/config.yaml" 644
}

# --- Docker ---------------------------------------------------------------------------

compose() { (cd "$dir" && "${docker[@]}" compose "$@"); }

as_root() { if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo "$@"; fi; }

install_docker() {
  if [ "$(uname -s)" != Linux ]; then
    fail 'Docker fehlt. Bitte Docker Desktop installieren: https://docs.docker.com/get-started/get-docker/' \
      'Docker is missing. Please install Docker Desktop: https://docs.docker.com/get-started/get-docker/'
  fi
  menu "$(t 'Docker fehlt auf diesem Rechner. Jetzt installieren?' 'Docker is missing on this machine. Install it now?')" \
    yes "$(t 'Ja, mit dem offiziellen Skript von get.docker.com' 'Yes, with the official script from get.docker.com')" \
    no "$(t 'Nein, abbrechen' 'No, stop')"
  [ "$choice" = yes ] || aborted
  local script
  script="$(mktemp)"
  if ! curl -fsSL https://get.docker.com -o "$script" || ! as_root sh "$script"; then
    rm -f "$script"
    fail 'Docker konnte nicht installiert werden.' 'Docker could not be installed.'
  fi
  rm -f "$script"
}

# Docker is there, but not Compose: take it from the package sources of the system.
install_compose() {
  menu "$(t 'Docker Compose fehlt. Jetzt installieren?' 'Docker Compose is missing. Install it now?')" \
    yes "$(t 'Ja, als Paket des Systems' 'Yes, as a package of the system')" \
    no "$(t 'Nein, abbrechen' 'No, stop')"
  [ "$choice" = yes ] || aborted
  local package
  if command -v apt-get > /dev/null; then
    as_root apt-get update || true
    for package in docker-compose-plugin docker-compose-v2; do
      if as_root apt-get install -y "$package"; then break; fi
    done
  elif command -v dnf > /dev/null; then as_root dnf install -y docker-compose-plugin || true
  elif command -v pacman > /dev/null; then as_root pacman -S --noconfirm docker-compose || true
  elif command -v apk > /dev/null; then as_root apk add docker-cli-compose || true
  fi
  docker compose version > /dev/null 2>&1 ||
    fail "Docker Compose konnte nicht installiert werden, siehe $compose_docs" \
      "Docker Compose could not be installed, see $compose_docs"
}

prepare_docker() {
  command -v docker > /dev/null || install_docker
  docker compose version > /dev/null 2>&1 || install_compose
  if ! docker info > /dev/null 2>&1; then
    # Either the user may not use Docker, or it is not running.
    if [ "$(id -u)" -ne 0 ] && command -v sudo > /dev/null; then
      say 'Docker braucht hier Administratorrechte.' 'Docker needs administrator rights here.'
      docker=(sudo docker)
    fi
    "${docker[@]}" info > /dev/null 2>&1 ||
      fail 'Docker läuft nicht. Bitte starten und das Skript noch einmal aufrufen.' \
        'Docker is not running. Please start it and run this script again.'
  fi
  done_ 'Docker und Docker Compose sind bereit.' 'Docker and Docker Compose are ready.'
}

# --- Settings -------------------------------------------------------------------------

# The address of this machine in the home network, or nothing.
own_address() {
  if command -v ip > /dev/null; then
    ip -4 route get 192.0.2.1 2> /dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1
  elif command -v ipconfig > /dev/null; then ipconfig getifaddr en0 2> /dev/null || true
  fi
}

address=''
ask_address() {
  [ -z "$address" ] || return 0
  ask "$(t 'Adresse dieses Rechners im Heimnetz' 'Address of this machine in the home network')" \
    "$(own_address)" '^([0-9]{1,3}\.){3}[0-9]{1,3}$' \
    "$(t 'Bitte eine Adresse wie 192.168.1.10 eingeben.' 'Please enter an address such as 192.168.1.10.')"
  address="$answer"
}

# Puts "keep it" in front of a menu if there is something to keep.
keep=()
offer_keep() {
  keep=()
  if "$@"; then keep=(keep "$(t 'So lassen, wie es ist' 'Leave it as it is')"); fi
}
configured() { [ -f "$dir/config.yaml" ]; }
has_claude() { has CLAUDE_CODE_OAUTH_TOKEN || has ANTHROPIC_API_KEY; }

ask_loki() {
  offer_keep configured
  menu "$(t 'Wo läuft Loki?' 'Where does Loki run?')" ${keep[@]+"${keep[@]}"} \
    enter "$(t 'Adresse eingeben' 'Enter the address')"
  if [ "$choice" = enter ]; then
    while :; do
      ask "$(t 'Adresse von Loki' 'Address of Loki')" "http://$(own_address):3100" \
        "^https?://[^][:space:]'\"@/]+(/[^[:space:]'\"@]*)?\$" \
        "$(t 'Bitte eine Adresse wie http://192.168.1.10:3100 eingeben.' 'Please enter an address such as http://192.168.1.10:3100.')"
      [[ "$answer" =~ ^https?://(localhost|127\.) ]] || break
      problem 'Im Container ist localhost der Container selbst. Bitte die Adresse im Heimnetz nehmen.' \
        'Inside the container, localhost is the container itself. Please use the address in the home network.'
    done
    loki_url="$answer"
  fi

  offer_keep configured
  menu "$(t 'Verlangt Loki eine Anmeldung?' 'Does Loki ask for a login?')" ${keep[@]+"${keep[@]}"} \
    none "$(t 'Nein' 'No')" \
    password "$(t 'Ja, Benutzer und Passwort' 'Yes, user and password')" \
    token "$(t 'Ja, ein Token' 'Yes, a token')"
  [ "$choice" != keep ] || return 0
  local user='' password='' token=''
  case "$choice" in
    password)
      ask "$(t 'Benutzer' 'User')" '' '.' "$(t 'Bitte etwas eingeben.' 'Please enter something.')"
      user="$answer"
      ask_secret "$(t 'Passwort (wird nicht angezeigt)' 'Password (not shown)')"
      password="$answer" ;;
    token)
      ask_secret "$(t 'Token (wird nicht angezeigt)' 'Token (not shown)')"
      token="$answer" ;;
  esac
  set_env LOKI_USERNAME "$user"
  set_env LOKI_PASSWORD "$password"
  set_env LOKI_TOKEN "$token"
}

ask_claude() {
  offer_keep has_claude
  menu "$(t 'Wie meldet sich LogBrief bei Claude an?' 'How does LogBrief sign in to Claude?')" ${keep[@]+"${keep[@]}"} \
    token "$(t 'Mit dem Abo: Token aus "claude setup-token"' 'With the subscription: token from "claude setup-token"')" \
    key "$(t 'Mit einem API-Schlüssel' 'With an API key')"
  case "$choice" in
    token)
      say 'Den Token gibt "claude setup-token" aus, auf einem Rechner mit Claude Code.' \
        '"claude setup-token" prints the token, on a machine with Claude Code.'
      ask_secret "$(t 'Token (wird nicht angezeigt)' 'Token (not shown)')"
      set_env CLAUDE_CODE_OAUTH_TOKEN "$answer"
      set_env ANTHROPIC_API_KEY '' ;;
    key)
      ask_secret "$(t 'API-Schlüssel (wird nicht angezeigt)' 'API key (not shown)')"
      set_env ANTHROPIC_API_KEY "$answer"
      set_env CLAUDE_CODE_OAUTH_TOKEN '' ;;
  esac
}

ask_delivery() {
  local something email host port security from to
  something="$(t 'Bitte etwas eingeben.' 'Please enter something.')"
  email='^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
  offer_keep configured
  menu "$(t 'Wie soll der Bericht ankommen?' 'How should the report arrive?')" ${keep[@]+"${keep[@]}"} \
    pushover "$(t 'Aufs Handy mit Pushover' 'On the phone with Pushover')" \
    ntfy "$(t 'Aufs Handy mit ntfy' 'On the phone with ntfy')" \
    email "$(t 'Per E-Mail' 'By email')" \
    webhook "$(t 'An einen Webhook' 'To a webhook')" \
    none "$(t 'Gar nicht, nur in der Web-Oberfläche' 'Not at all, only in the web interface')"
  case "$choice" in
    none) delivery='delivery: {}' ;;
    pushover)
      delivery='delivery:
  pushover: {}'
      say 'Den Token gibt es für eine eigene Anwendung: https://pushover.net/apps/build' \
        'The token is that of an application of your own: https://pushover.net/apps/build'
      ask_secret "$(t 'Token der Anwendung (wird nicht angezeigt)' 'Token of the application (not shown)')"
      set_env PUSHOVER_TOKEN "$answer"
      say 'Der Benutzerschlüssel steht nach dem Anmelden auf https://pushover.net' \
        'The user key is on https://pushover.net after signing in'
      ask_secret "$(t 'Benutzerschlüssel (wird nicht angezeigt)' 'User key (not shown)')"
      set_env PUSHOVER_USER "$answer" ;;
    ntfy)
      ask "$(t 'ntfy-Server' 'ntfy server')" https://ntfy.sh "^https?://[^[:space:]'\"@]+\$" \
        "$(t 'Bitte eine Adresse wie https://ntfy.sh eingeben.' 'Please enter an address such as https://ntfy.sh.')"
      delivery="delivery:
  ntfy:
    server: '$answer'"
      say 'Wer das Topic kennt, kann mitlesen. Der Vorschlag ist nicht zu erraten.' \
        'Everybody who knows the topic can read along. The suggestion cannot be guessed.'
      ask 'Topic' "logbrief-$(random 12)" '^[-_A-Za-z0-9]{1,64}$' \
        "$(t 'Nur Buchstaben, Ziffern, - und _, höchstens 64.' 'Only letters, digits, - and _, at most 64.')"
      topic="$answer"
      set_env NTFY_TOPIC "$topic"
      ask_secret "$(t 'ntfy-Token, falls nötig (sonst Enter)' 'ntfy token, if needed (otherwise Enter)')" optional
      set_env NTFY_TOKEN "$answer" ;;
    email)
      ask "$(t 'Mailserver (SMTP)' 'Mail server (SMTP)')" '' '^[A-Za-z0-9.-]+$' "$something"
      host="$answer"
      menu "$(t 'Verschlüsselung' 'Encryption')" \
        starttls 'STARTTLS, Port 587' tls 'TLS, Port 465'
      security="$choice"
      if [ "$security" = tls ]; then port=465; else port=587; fi
      ask "$(t 'Absender' 'From')" '' "$email" \
        "$(t 'Bitte eine E-Mail-Adresse eingeben.' 'Please enter an email address.')"
      from="$answer"
      ask "$(t 'Empfänger' 'To')" "$from" "$email" \
        "$(t 'Bitte eine E-Mail-Adresse eingeben.' 'Please enter an email address.')"
      to="$answer"
      delivery="delivery:
  email:
    host: '$host'
    port: $port
    security: $security
    from: '$from'
    to: ['$to']"
      ask "$(t 'Benutzer beim Mailserver' 'User at the mail server')" "$from" '.' "$something"
      set_env SMTP_USERNAME "$answer"
      ask_secret "$(t 'Passwort (wird nicht angezeigt)' 'Password (not shown)')"
      set_env SMTP_PASSWORD "$answer" ;;
    webhook)
      delivery='delivery:
  webhook: {}'
      ask "$(t 'Adresse des Webhooks' 'Address of the webhook')" '' '^https?://[^[:space:]]+$' \
        "$(t 'Bitte eine Webadresse eingeben.' 'Please enter a web address.')"
      set_env WEBHOOK_URL "$answer"
      ask_secret "$(t 'Token, falls nötig (sonst Enter)' 'Token, if needed (otherwise Enter)')" optional
      set_env WEBHOOK_TOKEN "$answer" ;;
  esac
}

ask_time() {
  offer_keep configured
  menu "$(t 'Wann soll der Bericht kommen?' 'When should the report come?')" ${keep[@]+"${keep[@]}"} \
    07:00 "$(t 'Täglich um 07:00' 'Daily at 07:00')" \
    enter "$(t 'Andere Uhrzeit' 'Another time')"
  case "$choice" in
    keep) ;;
    enter)
      ask "$(t 'Uhrzeit' 'Time')" 06:30 '^([01][0-9]|2[0-3]):[0-5][0-9]$' \
        "$(t 'Bitte eine Uhrzeit wie 06:30 eingeben.' 'Please enter a time such as 06:30.')"
      report_time="$answer" ;;
    *) report_time="$choice" ;;
  esac
}

ask_web() {
  offer_keep has WEB_BIND
  # .env.example already has a value, so it only counts together with an own configuration.
  configured || keep=()
  menu "$(t 'Von wo ist die Web-Oberfläche erreichbar?' 'From where can the web interface be reached?')" ${keep[@]+"${keep[@]}"} \
    network "$(t 'Aus dem Heimnetz, mit Passwort' 'From the home network, with a password')" \
    local "$(t 'Nur von diesem Rechner' 'Only from this machine')"
  case "$choice" in
    network)
      ask_address
      set_env WEB_BIND "$address"
      web_address="$address"
      while :; do
        ask_secret "$(t 'Passwort (Enter: eines erzeugen)' 'Password (Enter: generate one)')" optional
        if [ -z "$answer" ] || [ "${#answer}" -ge 12 ]; then break; fi
        problem 'Bitte mindestens 12 Zeichen, sonst lässt es sich erraten.' \
          'Please use at least 12 characters, otherwise it can be guessed.'
      done
      if [ -z "$answer" ]; then answer="$(random 8)"; web_password="$answer"; fi
      set_env WEB_PASSWORD "$answer" ;;
    local)
      set_env WEB_BIND 127.0.0.1
      set_env WEB_PASSWORD ''
      web_address=127.0.0.1 ;;
  esac
}

write_files() {
  local i
  [ -f "$dir/.env" ] || replace_file "$dir/.env" 600 < "$dir/.env.example"
  # The container reads it as another user, so it must be readable. It has no secrets.
  configured || replace_file "$dir/config.yaml" 644 < "$template"
  for ((i = 0; i < ${#env_names[@]}; i++)); do write_env "${env_names[i]}" "${env_values[i]}"; done
  [ -z "$loki_url" ] || set_yaml source url "'$loki_url'"
  [ -z "$report_time" ] || set_yaml schedule time "'$report_time'"
  [ -z "$delivery" ] || set_delivery "$delivery"
  [ -z "$new_language" ] || set_yaml claude language "$new_language"
  done_ "Gespeichert: $dir/.env und config.yaml" "Saved: $dir/.env and config.yaml"
}

# --- What the menu offers -------------------------------------------------------------
# main calls these by the key that was chosen.

settings() {
  loki_url='' report_time='' delivery='' new_language='' topic=''
  web_address='' web_password='' grafana_password='' template=''
  own_queries=false example=''
  if ! configured; then
    new_language="$lang"
    template="$dir/config.example.yaml"
    if [ "$setup" = logbrief ]; then
      menu "$(t 'Welche Logs liegen in Loki?' 'Which logs are in Loki?')" \
        ipfire "$(t 'Von der Firewall IPFire' 'From the firewall IPFire')" \
        nginx-proxy-manager "$(t 'Vom Nginx Proxy Manager' 'From Nginx Proxy Manager')" \
        pi-hole "$(t 'Von Pi-hole' 'From Pi-hole')" \
        home-assistant "$(t 'Von Home Assistant' 'From Home Assistant')" \
        generic "$(t 'Andere (Beispiel zum Anpassen)' 'Others (an example to adapt)')"
      example="$choice"
      template="$root/examples/$example/config.example.yaml"
      own_queries=true
    fi
  fi
  if [ "$setup" = logbrief ]; then ask_loki; fi
  ask_claude
  ask_delivery
  ask_time
  if [ "$setup" = ipfire ] && ! has GRAFANA_PASSWORD; then
    heading 'Grafana und Syslog' 'Grafana and syslog'
    # Grafana takes this password only at its first start, so it is not asked for again.
    ask_secret "$(t 'Passwort für Grafana, Benutzer admin (Enter: eines erzeugen)' 'Password for Grafana, user admin (Enter: generate one)')" optional
    if [ -z "$answer" ]; then answer="$(random 8)"; grafana_password="$answer"; fi
    set_env GRAFANA_PASSWORD "$answer"
    ask_address
    set_env SYSLOG_BIND "$address"
  fi
  ask_web
  printf '\n'
  write_files

  if $own_queries; then
    heading 'Noch ein Schritt' 'One more step'
    say "Passe die Abfragen in $dir/config.yaml an die Labels in deinem Loki an." \
      "Adapt the queries in $dir/config.yaml to the labels in your Loki."
    case "$example" in
      nginx-proxy-manager | pi-hole | home-assistant)
        say "Sie passen schon, wenn die Logs so nach Loki kommen: $examples/$example" \
          "They fit already if the logs get into Loki this way: $examples/$example" ;;
    esac
    menu "$(t 'Wie weiter?' 'What next?')" \
      later "$(t 'Erst anpassen, danach bash install.sh noch einmal aufrufen' 'Adapt them first, then run bash install.sh again')" \
      start "$(t 'Die Abfragen passen schon, jetzt starten' 'The queries fit already, start now')"
    if [ "$choice" = later ]; then show_access; return; fi
  fi
  start
  show_access
}

start() {
  heading 'LogBrief wird gestartet' 'Starting LogBrief'
  # Also works without the internet if the images are there.
  compose pull --policy missing || fail 'Die Images konnten nicht geladen werden, siehe oben.' 'The images could not be downloaded, see above.'
  compose run --rm --no-deps logbrief check ||
    fail "Bitte in $dir/config.yaml oder .env beheben, dann bash install.sh noch einmal aufrufen." \
      "Please fix it in $dir/config.yaml or .env, then run bash install.sh again."
  # A changed config.yaml is only read by a new container.
  compose rm -sf logbrief
  compose up -d || fail 'Das Starten hat nicht geklappt, siehe oben.' 'Starting failed, see above.'
  done_ 'LogBrief läuft.' 'LogBrief is running.'
}

# What somebody needs to know now. Generated passwords are shown only here.
show_access() {
  heading 'Gut zu wissen' 'Good to know'
  if [ -n "$topic" ]; then
    say "- Abonniere dieses Topic in der ntfy-App: $topic" "- Subscribe to this topic in the ntfy app: $topic"
  fi
  if [ -n "$web_address" ]; then
    say "- Web-Oberfläche: http://$web_address:8080" "- Web interface: http://$web_address:8080"
    if [ -n "$web_password" ]; then
      say "  Passwort: $web_password (Benutzername beliebig)" "  Password: $web_password (any user name)"
    fi
    if [ "$setup" = ipfire ]; then say "- Grafana: http://$web_address:3000" "- Grafana: http://$web_address:3000"; fi
  fi
  if [ -n "$grafana_password" ]; then
    say "- Grafana-Anmeldung: admin / $grafana_password" "- Grafana login: admin / $grafana_password"
  fi
  if [ "$setup" = ipfire ] && [ -n "$address" ]; then
    say "- In IPFire unter Logs in den Log-Einstellungen das Remote-Logging einschalten: $address, UDP" \
      "- In IPFire under Logs → Log Settings, switch on remote logging: $address, UDP"
    say '- In IPFire das Logging jeder Regel einschalten, die etwas von außen hereinlässt' \
      '- In IPFire, switch on logging for every rule that lets something in from the outside'
  fi
  say '- Probebericht, Einstellungen und Aktualisieren: bash install.sh noch einmal aufrufen' \
    '- Trial report, settings and updates: run bash install.sh again'
}

trial() {
  heading 'Probebericht, es wird nichts verschickt' 'Trial report, nothing is sent'
  compose run --rm logbrief run --dry-run ||
    fail 'Der Probebericht hat nicht geklappt, siehe oben.' 'The trial report failed, see above.'
}

update() {
  heading 'Neueste Version holen' 'Getting the latest version'
  if [ -e "$root/.git" ]; then git -C "$root" pull --ff-only; fi && compose pull ||
    fail 'Die neueste Version konnte nicht geholt werden, siehe oben.' 'Could not get the latest version, see above.'
  start
}

installed() { [ -f "$1/.env" ] && [ -f "$1/config.yaml" ]; }

main() {
  case "${1:-}" in
    '') ;;
    -h | --help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
  esac
  trap 'printf "%s\n" "$reset"; exit 130' INT

  printf '%sLogBrief%s\n' "$bold" "$reset"
  case "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}" in
    de*) menu 'Sprache / Language' de Deutsch en English ;;
    *) menu 'Language / Sprache' en English de Deutsch ;;
  esac
  lang="$choice"
  prepare_docker
  get_files

  local both="$root/examples/ipfire"
  if installed "$both" && ! installed "$root"; then setup=ipfire
  elif installed "$root" && ! installed "$both"; then setup=logbrief
  else
    menu "$(t 'Was soll eingerichtet werden?' 'What should be set up?')" \
      ipfire "$(t 'Alles für IPFire: LogBrief, Loki, Alloy und Grafana' 'Everything for IPFire: LogBrief, Loki, Alloy and Grafana')" \
      logbrief "$(t 'Nur LogBrief, Loki läuft schon' 'Only LogBrief, Loki is already running')"
    setup="$choice"
  fi
  if [ "$setup" = ipfire ]; then dir="$both"; else dir="$root"; fi

  if ! installed "$dir"; then settings; return; fi
  menu "$(t 'LogBrief ist eingerichtet. Was möchtest du tun?' 'LogBrief is set up. What would you like to do?')" \
    trial "$(t 'Probebericht zeigen, ohne ihn zu verschicken' 'Show a trial report without sending it')" \
    settings "$(t 'Einstellungen ändern' 'Change settings')" \
    start "$(t 'Starten oder neu starten' 'Start or restart')" \
    update "$(t 'Auf die neueste Version aktualisieren' 'Update to the latest version')" \
    quit "$(t 'Beenden' 'Quit')"
  case "$choice" in
    quit) ;;
    *) "$choice" ;;
  esac
}

# In one line, so that Bash has read everything before an update replaces this file.
main "$@"; exit
