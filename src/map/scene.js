// What the three views share: the connections as nodes and links, the colours and the brush.
/* global d3 */

// Control characters cannot come from logs, so no address or service is mixed up with these.
export const FIREWALL = '\0firewall';
export const OTHERS = '\0others';
export const LAN = 'LAN';
// Addresses that were too many to be looked up have no country, which is not an unknown one.
export const KINDS = ['reached', 'refused', 'blocked'];

const mostOrigins = 11;
const mostServices = 8;
const mostAddresses = 12;

const byTotal = (rows, key) =>
  d3
    .rollups(
      rows,
      (some) => d3.sum(some, (row) => row.total),
      (row) => row[key],
    )
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

/** Links between the same two nodes become one; each row remembers in which links it is. */
function join(rows, keys) {
  const links = d3
    .groups(rows, (row) => JSON.stringify(keys.map((key) => row[key])))
    .map(([, some]) => {
      const link = {
        ...Object.fromEntries(keys.map((key) => [key, some[0][key]])),
        hours: d3.range(some[0].hours.length).map((h) => d3.sum(some, (row) => row.hours[h])),
        total: d3.sum(some, (row) => row.total),
        // How thick it is drawn, from 0 to 1. It follows the chosen hour smoothly.
        weight: 0,
        lit: true,
      };
      for (const row of some) row.links.push(link);
      return link;
    });
  return Object.assign(links, {
    peak: d3.max(links, (link) => link.total) || 1,
    peakHour: d3.max(links, (link) => d3.max(link.hours)) || 1,
  });
}

/** Folds what is too much for a graph, and joins the rest. */
export function prepare(connections) {
  const rows = connections.map((one) => ({
    ...one,
    to: one.to || FIREWALL,
    country: one.country || (one.from ? '' : OTHERS),
    total: d3.sum(one.hours),
    links: [],
  }));
  const origins = byTotal(rows, 'country').filter((code) => code !== OTHERS);
  const shownOrigins = origins.length > mostOrigins + 1 ? origins.slice(0, mostOrigins) : origins;
  const services = byTotal(
    rows.filter((row) => row.to !== FIREWALL),
    'to',
  );
  const shownServices =
    services.length > mostServices + 1 ? services.slice(0, mostServices) : services;
  for (const row of rows) {
    row.origin = shownOrigins.includes(row.country) ? row.country : OTHERS;
    row.service = row.to === FIREWALL || shownServices.includes(row.to) ? row.to : OTHERS;
  }
  // The most frequent ones of each kind, or scanners would push out everybody else.
  const named = rows.filter((row) => row.from !== '');
  const addresses = new Set(
    KINDS.flatMap((kind) =>
      byTotal(
        named.filter((row) => row.kind === kind),
        'from',
      ).slice(0, mostAddresses),
    ),
  );
  const withRest = (shown, key) =>
    rows.some((row) => row[key] === OTHERS) ? [...shown, OTHERS] : shown;
  return {
    rows,
    origins: withRest(shownOrigins, 'origin'),
    countries: origins,
    services: withRest(shownServices, 'service'),
    byCountry: join(rows, ['country', 'service', 'kind']),
    byOrigin: join(rows, ['origin', 'service', 'kind']),
    byAddress: join(
      named.filter((row) => addresses.has(row.from)),
      ['from', 'country', 'listed', 'service', 'kind'],
    ),
  };
}

/** Which of its links is the thickest now. */
export const strongest = (links) => links.reduce((a, b) => (b.weight > a.weight ? b : a));

// The logo of LogBrief, as in src/ui.ts.
const logoFile = new Path2D(
  'M14 5h31a6 6 0 0 1 6 6v44a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V11a6 6 0 0 1 6-6z',
);
const logoLines = new Path2D('M17 27h10M17 38h19M17 49h24');
const logoSpark = new Path2D(
  'M48 3Q50.8 14.2 62 17Q50.8 19.8 48 31Q45.2 19.8 34 17Q45.2 14.2 48 3z',
);

/** Draws on the canvas in the colours of the page. */
export class Brush {
  constructor(context, look) {
    this.g = context;
    this.look = look;
    this.probe = document.body.appendChild(document.createElement('i'));
    this.probe.hidden = true;
    this.family = getComputedStyle(document.body).fontFamily;
    this.recolour();
  }

  /** Reads the colours from the style sheet, so that they fit light and dark. */
  recolour() {
    const names = {
      reached: 'chart',
      refused: 'critical',
      blocked: 'muted-foreground',
      card: 'card',
      ink: 'foreground',
      quiet: 'muted-foreground',
      line: 'border',
      land: 'map-land',
      sea: 'map-sea',
    };
    this.colours = {};
    for (const [name, variable] of Object.entries(names)) {
      this.probe.style.color = `var(--${variable})`;
      this.colours[name] = getComputedStyle(this.probe).color;
    }
  }

  font(size, weight = 400) {
    this.g.font = `${weight} ${size}px ${this.family}`;
  }

  text(
    text,
    x,
    y,
    { size = 13, weight = 600, colour = this.colours.ink, align = 'left', halo, width } = {},
  ) {
    const { g } = this;
    this.font(size, weight);
    g.textAlign = align;
    g.textBaseline = 'middle';
    let shown = text;
    if (width && g.measureText(shown).width > width) {
      while (shown.length > 1 && g.measureText(`${shown}…`).width > width)
        shown = shown.slice(0, -1);
      shown += '…';
    }
    if (halo) {
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = this.colours.card;
      g.strokeText(shown, x, y);
    }
    g.fillStyle = colour;
    g.fillText(shown, x, y);
  }

  disc(x, y, radius, colour) {
    this.g.beginPath();
    this.g.arc(x, y, radius, 0, 2 * Math.PI);
    this.g.fillStyle = colour;
    this.g.fill();
  }

  /** The picture of a service: its logo, or else its first letter. */
  tile(id, x, y, size) {
    const { g, colours } = this;
    const firewall = id === FIREWALL;
    const logo = this.look.logo(id);
    if (logo) {
      const scale = size / Math.max(logo.naturalWidth, logo.naturalHeight);
      const [width, height] = [logo.naturalWidth * scale, logo.naturalHeight * scale];
      return g.drawImage(logo, x - width / 2, y - height / 2, width, height);
    }
    g.beginPath();
    g.roundRect(x - size / 2, y - size / 2, size, size, size * 0.24);
    g.fillStyle = colours.card;
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = firewall ? colours.ink : colours.quiet;
    g.stroke();
    if (firewall) {
      g.save();
      g.translate(x - size * 0.38, y - size * 0.38);
      g.scale((size * 0.76) / 64, (size * 0.76) / 64);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.fillStyle = colours.ink;
      g.fill(logoFile);
      g.strokeStyle = colours.card;
      g.lineWidth = 5.5;
      g.stroke(logoLines);
      g.lineWidth = 10;
      g.stroke(logoSpark);
      g.fillStyle = colours.reached;
      g.fill(logoSpark);
      g.restore();
    } else {
      const letter = id === OTHERS ? '…' : ([...this.look.service(id)][0] ?? '').toUpperCase();
      this.text(letter, x, y + 0.5, { size: size * 0.5, align: 'center' });
    }
  }
}
