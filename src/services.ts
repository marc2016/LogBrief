// Says which service a domain such as cloud.example.org stands for. Well-known ones are
// recognised by their name in it, the others can be set.
import { readFileSync } from 'node:fs';
import type { Config } from './config.ts';
import { hasLogo, logoName } from './logos.ts';

export interface Service {
  name: string;
  /** Its logo below /logos/, if LogBrief has one. */
  logo?: string | undefined;
}

export type FindService = (value: string) => Service | undefined;

/**
 * The name of each service, its logo in Simple Icons if it may be used, and what else it is
 * called in domains. After a change run `npm run logos`.
 */
export const catalog: readonly (readonly [name: string, logo?: string, ...others: string[]])[] = [
  ['Actual Budget', 'actualbudget', 'actual'],
  ['AdGuard Home', 'adguard', 'adguard', 'agh'],
  ['Adminer', 'adminer'],
  ['AFFiNE', 'affine'],
  ['Apache Guacamole', '', 'guacamole', 'guac'],
  ['Audiobookshelf', 'audiobookshelf', 'abs'],
  ['Authelia'],
  ['authentik', 'authentik'],
  ['Baserow', 'baserow'],
  ['Bazarr'],
  ['Bitwarden', 'bitwarden'],
  ['BookStack', 'bookstack'],
  ['Cal.com', 'caldotcom'],
  ['Calibre-Web', 'calibreweb', 'calibre'],
  ['changedetection.io', 'changedetection', 'changedetection'],
  ['Chatwoot', 'chatwoot'],
  ['Cockpit', 'cockpit'],
  ['code-server', '', 'vscode'],
  ['Collabora Online', 'collaboraonline', 'collabora'],
  ['Coolify', 'coolify'],
  ['Dashy'],
  ['Dawarich'],
  ['Directus', 'directus'],
  ['Discourse', 'discourse'],
  ['Docker', 'docker'],
  ['Docmost'],
  ['Dozzle'],
  ['draw.io', 'diagramsdotnet', 'diagrams'],
  ['Duplicati', 'duplicati'],
  ['Element', 'element'],
  ['Emby', 'emby'],
  ['ESPHome', 'esphome'],
  ['evcc'],
  ['Excalidraw', 'excalidraw'],
  ['File Browser'],
  ['Firefly III', 'fireflyiii', 'firefly'],
  ['Forgejo'],
  ['FreshRSS', 'freshrss'],
  ['Frigate', 'frigate'],
  ['FRITZ!Box', 'fritz', 'fritz'],
  ['Ghost', 'ghost'],
  ['Gitea', 'gitea'],
  ['GitLab', 'gitlab'],
  ['Glances'],
  ['Gotify'],
  ['Grafana', 'grafana'],
  ['Grocy', 'grocy'],
  ['HedgeDoc'],
  ['Heimdall'],
  ['Home Assistant', 'homeassistant', 'hass', 'ha'],
  ['Homarr', 'homarr'],
  ['Homebridge', 'homebridge'],
  ['Homepage', 'homepage'],
  ['Immich', 'immich'],
  ['InfluxDB', 'influxdb', 'influx'],
  ['Invidious', 'invidious'],
  ['Invoice Ninja', 'invoiceninja'],
  ['ioBroker', 'iobroker'],
  ['Jellyfin', 'jellyfin'],
  ['Jellyseerr'],
  ['Jenkins'],
  ['Jitsi Meet', 'jitsi', 'jitsi'],
  ['Joplin', 'joplin'],
  ['Jupyter', 'jupyter', 'jupyterhub', 'jupyterlab'],
  ['Karakeep', 'karakeep', 'hoarder'],
  ['Kavita'],
  ['Keycloak'],
  ['Kibana', 'kibana'],
  ['Kimai'],
  ['Komga'],
  ['Lidarr'],
  ['Linkding'],
  ['Linkwarden'],
  ['mailcow'],
  ['Mastodon', 'mastodon'],
  ['Matomo', 'matomo'],
  ['Matrix', 'matrix', 'synapse'],
  ['Mattermost', 'mattermost'],
  ['Mealie', 'mealie'],
  ['MediaWiki'],
  ['Metabase', 'metabase'],
  ['Miniflux'],
  ['MinIO', 'minio'],
  ['Moodle', 'moodle'],
  ['Mosquitto', 'eclipsemosquitto'],
  ['Mumble', 'mumble'],
  ['n8n', 'n8n'],
  ['Navidrome'],
  ['Netdata', 'netdata'],
  ['Nextcloud', 'nextcloud'],
  ['Nginx Proxy Manager', 'nginxproxymanager', 'npm'],
  ['Node-RED', 'nodered'],
  ['ntfy', 'ntfy'],
  ['OctoPrint', 'octoprint'],
  ['Odoo', 'odoo'],
  ['Ollama', 'ollama'],
  ['ONLYOFFICE', 'onlyoffice'],
  ['Open WebUI'],
  ['openHAB', 'openhab'],
  ['openmediavault', 'openmediavault', 'omv'],
  ['OPNsense', 'opnsense'],
  ['Outline', 'outline'],
  ['Overleaf', 'overleaf'],
  ['Overseerr'],
  ['ownCloud', 'owncloud'],
  ['Paperless-ngx', 'paperlessngx', 'paperless'],
  ['Penpot', 'penpot'],
  ['pfSense', 'pfsense'],
  ['pgAdmin'],
  ['PhotoPrism'],
  ['phpMyAdmin', 'phpmyadmin', 'pma'],
  ['Pi-hole', 'pihole'],
  ['Pixelfed', 'pixelfed'],
  ['Plausible', 'plausibleanalytics'],
  ['Plex', 'plex'],
  ['Portainer', 'portainer'],
  ['Prometheus', 'prometheus'],
  ['Prowlarr'],
  ['Proxmox', 'proxmox', 'pve'],
  ['qBittorrent', 'qbittorrent', 'qbit'],
  ['QNAP', 'qnap'],
  ['Radarr', 'radarr'],
  ['Rocket.Chat', 'rocketdotchat'],
  ['Roundcube', 'roundcube'],
  ['RustDesk', 'rustdesk'],
  ['SABnzbd'],
  ['Seafile', 'seafile'],
  ['SearXNG', 'searxng', 'searx'],
  ['Shelly', 'shelly'],
  ['Sonarr', 'sonarr'],
  ['SonarQube', 'sonarqubeserver'],
  ['Stirling PDF', '', 'stirling'],
  ['Syncthing', 'syncthing'],
  ['Synology', 'synology', 'dsm'],
  ['Tandoor'],
  ['Tasmota', 'tasmota'],
  ['Tautulli'],
  ['TeamSpeak', 'teamspeak'],
  ['Traccar', 'traccar'],
  ['Traefik', 'traefikproxy'],
  ['Transmission', 'transmission'],
  ['Trilium', 'trilium'],
  ['TrueNAS', 'truenas'],
  ['Umami'],
  ['UniFi', 'ubiquiti', 'ubiquiti'],
  ['Unraid', 'unraid'],
  ['Uptime Kuma', 'uptimekuma', 'uptime', 'kuma'],
  ['Vaultwarden', 'vaultwarden'],
  ['Vikunja', 'vikunja'],
  ['wallabag', 'wallabag'],
  ['Webmin', 'webmin'],
  ['Wiki.js', 'wikidotjs'],
  ['WireGuard', 'wireguard'],
  ['WordPress', 'wordpress'],
  ['Zigbee2MQTT', 'zigbee2mqtt', 'z2m'],
  ['Zulip', 'zulip'],
];

/** "Home Assistant", "home-assistant" and "homeassistant" are the same. */
const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const byName = new Map<string, Service>();
for (const [name, logo, ...others] of catalog)
  for (const one of [name, ...others])
    byName.set(plain(one), { name, ...(logo && { logo: `${logo}.svg` }) });

export interface Logo {
  color: string;
  path: string;
}

/** The logos of Simple Icons that the catalog names. */
const logos = new Map(
  Object.entries(
    JSON.parse(readFileSync(new URL('./logos.json', import.meta.url), 'utf8')) as Record<
      string,
      Logo
    >,
  ),
);

/** How bright a colour is for the eye, from 0 to 1. */
function brightness(color: string): number {
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) => {
    const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** A logo by its name below /logos/, as a picture: a tile in the colour of the brand, so that it fits light and dark. */
export function logoPicture(name: string): string | undefined {
  const logo = name.endsWith('.svg') && logos.get(name.slice(0, -4));
  if (!logo) return undefined;
  const shape = brightness(logo.color) > 0.45 ? '#111' : '#fff';
  return (
    // Without a size, some browsers do not draw it on a canvas.
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24">' +
    `<rect width="24" height="24" rx="5.5" fill="#${logo.color}"/>` +
    `<path transform="translate(4.2 4.2) scale(.65)" fill="${shape}" d="${logo.path}"/></svg>`
  );
}

const domain = /^(?:[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;

const normal = (value: string) => value.trim().toLowerCase().replace(/\.$/, '');

/** Whether a text is a domain such as cloud.example.org, in lower case and without a port. */
export const isDomain = (value: string): boolean => value.length <= 253 && domain.test(value);

/** The labels of a domain before the part that somebody has registered. */
function ownLabels(value: string): string[] {
  const host = normal(value).replace(/:\d+$/, '');
  if (!isDomain(host)) return [];
  const labels = host.split('.');
  // At home, nextcloud.lan and nextcloud.fritz.box are names of devices.
  const atHome = /\.(lan|local|home|internal|intranet|localdomain|test)$/.test(host);
  return labels.slice(0, atHome ? -1 : -2);
}

/** Whether a value looks like the address of a service: a domain, or an address with a port. */
export const mayBeService = (value: string): boolean =>
  ownLabels(value).length > 0 || /^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(value);

function recognise(value: string): Service | undefined {
  for (const label of ownLabels(value)) {
    const whole = byName.get(plain(label));
    if (whole) return whole;
    // Such as my-nextcloud or nextcloud2. Short names would be found by accident.
    for (const part of [label, ...label.split(/[-_]/)]) {
      const name = plain(part).replace(/\d+$/, '');
      const service = name.length >= 4 && byName.get(name);
      if (service) return service;
    }
  }
  return undefined;
}

/**
 * Finds the service behind a value.
 * @param set services by domain or other value, which go first; "-" stands for none
 * @param directory where the logos are kept that were set by their address
 */
export function servicesIn(set: Config['services'], directory: string): FindService {
  const own = new Map(
    Object.entries(set).map(([value, one]) => [
      normal(value),
      typeof one === 'string' ? { name: one, logo: undefined } : one,
    ]),
  );
  return (value) => {
    const given = own.get(normal(value));
    if (!given) return recognise(value);
    const { name, logo } = given;
    if (name && /^[-–—]$/.test(name)) return undefined;
    const service = name ? (byName.get(plain(name)) ?? { name }) : recognise(value);
    // Until it is there, the service looks as it would without it.
    if (!logo || !hasLogo(directory, logo)) return service;
    return { name: service?.name ?? value, logo: logoName(logo) };
  };
}
