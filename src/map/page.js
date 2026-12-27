// The map of connections. Texts from logs only ever go into textContent or onto the canvas.
/* global d3 */
import { createFlow } from './flow.js';
import { createGlobe } from './globe.js';
import { createNet } from './net.js';
import { Brush, FIREWALL, KINDS, LAN, OTHERS, prepare } from './scene.js';

const $ = (id) => document.getElementById(id);
const canvas = $('graph');
const [fewRows, mostRows] = [8, 200];
const mostDots = 600;

async function load(address) {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address}: ${response.status}`);
  return response.json();
}

function start(content, world) {
  const { words, times, connections } = content;
  const data = prepare(connections);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const number = new Intl.NumberFormat(content.locale);

  /** 0 stands for the whole day, 1 for its first hour. */
  let hour = 0;
  let view = 'globe';
  let chosen;
  let pointed;
  let playing = false;
  let showAll = false;
  const shown = { reached: true, refused: true, blocked: true };

  const linesAt = (one, at) => (at ? one.hours[at - 1] : one.total);
  const countOf = (one) => (shown[one.kind] ? linesAt(one, hour) : 0);

  // Logos are fetched once and drawn as soon as they are there.
  const logos = new Map(
    Object.entries(content.services).flatMap(([id, { logo }]) => {
      if (!logo) return [];
      const image = new Image();
      image.src = `/logos/${logo}`;
      return [[id, image]];
    }),
  );
  const look = {
    home: words.home,
    number: (value) => number.format(value),
    country: (code) =>
      code === LAN
        ? words.lan
        : code === OTHERS
          ? words.others
          : (content.countries[code] ?? words.unknown),
    service: (id, short = false) => {
      if (id === FIREWALL) return words.firewall;
      if (id === OTHERS) return words.others;
      const { name } = content.services[id] ?? {};
      return name ?? (short && /^[a-z]/i.test(id) ? id.split('.')[0] : id);
    },
    logo: (id) => {
      const image = logos.get(id);
      return image?.complete && image.naturalWidth > 0 ? image : undefined;
    },
  };
  const peaks = new Map();
  for (const links of [data.byCountry, data.byOrigin, data.byAddress])
    for (const link of links) peaks.set(link, links);
  /** The root makes small numbers visible next to big ones. */
  const weightAt = (link, at) => {
    const { peak, peakHour } = peaks.get(link);
    return shown[link.kind] ? Math.sqrt(linesAt(link, at) / (at ? peakHour : peak)) : 0;
  };

  const context = canvas.getContext('2d');
  const brush = new Brush(context, look);
  const shared = { data, world, home: content.home, look, calm, weightAt, countOf };
  const views = {
    globe: createGlobe(shared),
    flow: createFlow(shared),
    net: createNet(shared),
  };

  // What is chosen or pointed at

  const matches = (row, spot) => !spot || row[spot.key] === spot.id;
  function light() {
    for (const row of data.rows) for (const link of row.links) link.lit = false;
    for (const row of data.rows)
      if (matches(row, chosen) && matches(row, pointed))
        for (const link of row.links) link.lit = true;
  }
  const same = (a, b) => a?.key === b?.key && a?.id === b?.id;
  function point(spot) {
    if (same(spot, pointed)) return;
    pointed = spot;
    light();
  }
  function choose(spot) {
    chosen = same(spot, chosen) ? undefined : spot;
    pointed = undefined;
    light();
    update();
  }
  const nameOf = ({ key, id }) => {
    if (key === 'from') return id || words.otherAddresses;
    if (key === 'to' || key === 'service') return look.service(id);
    return look.country(id);
  };

  // The dots that travel along the links

  let dots = [];
  function moveDots(seconds) {
    const { links, speed } = views[view];
    const step = calm.matches ? 1 : Math.min(1, seconds * 6);
    for (const link of links) link.weight += (weightAt(link, hour) - link.weight) * step;
    if (calm.matches) {
      dots = [];
      return;
    }
    const often = width < 600 ? 2.7 : 5;
    for (const link of links)
      if (link.weight > 0.01 && dots.length < mostDots)
        if (Math.random() < seconds * (0.35 + link.weight * often))
          dots.push({
            link,
            t: 0,
            speed: (0.22 + Math.random() * 0.14) * (speed?.(link) ?? 1),
            lane: Math.random() - 0.5,
          });
    for (const dot of dots) dot.t += dot.speed * seconds;
    dots = dots.filter((dot) => dot.t < 1 && shown[dot.link.kind]);
  }
  function drawDots() {
    const { position } = views[view];
    for (const { link, t, lane } of dots) {
      const strength = link.lit ? 1 : 0.08;
      const colour = brush.colours[link.kind];
      for (const behind of [3, 2, 1, 0]) {
        const place = position(link, Math.max(0, t - behind * 0.012), lane);
        if (!place) continue;
        context.globalAlpha = strength * (behind ? 0.4 - behind * 0.1 : Math.min(1, t * 12));
        brush.disc(place.x, place.y, behind ? 2 : 2.4, colour);
      }
    }
    context.globalAlpha = 1;
  }

  // Drawing

  let width = 0;
  let height = 0;
  let spots = [];
  let last = 0;
  let sinceHour = 0;
  let onScreen = true;

  function resize() {
    const stage = $('stage');
    stage.style.height = view !== 'globe' && stage.clientWidth < 600 ? '580px' : '';
    width = stage.clientWidth;
    height = stage.clientHeight;
    const density = Math.min(2, devicePixelRatio || 1);
    canvas.width = width * density;
    canvas.height = height * density;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(density, 0, 0, density, 0, 0);
    views[view].resize(width, height);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const seconds = Math.min(0.05, (now - last) / 1_000);
    last = now;
    if (!onScreen || !width) return;
    if (playing && (sinceHour += seconds) > 0.8) {
      sinceHour = 0;
      hour = hour + 1 >= times.length ? 0 : hour + 1;
      playing = hour > 0;
      update();
    }
    views[view].step?.(seconds, pointed);
    moveDots(seconds);
    context.clearRect(0, 0, width, height);
    spots = views[view].draw(brush, drawDots);
  }

  // The controls and the table

  const bars = times.slice(1).map((_, i) => {
    const bar = document.createElement('div');
    bar.className =
      'flex h-full flex-1 cursor-pointer flex-col justify-end gap-px opacity-35 data-on:opacity-100';
    for (const colour of ['bg-muted-foreground', 'bg-critical', 'bg-chart']) {
      const part = document.createElement('span');
      part.className = `block rounded-[2px] ${colour}`;
      bar.append(part);
    }
    bar.addEventListener('click', () => {
      playing = false;
      hour = hour === i + 1 ? 0 : i + 1;
      update();
    });
    $('hours').append(bar);
    return bar;
  });
  const barKinds = KINDS.toReversed();
  $('hour').max = String(times.length - 1);

  const element = (name, classes, ...content) => {
    const one = document.createElement(name);
    one.className = classes;
    one.append(...content);
    return one;
  };
  const dotLooks = {
    reached: 'bg-chart',
    refused: 'bg-critical',
    blocked: 'bg-muted-foreground',
  };

  const listedLook = 'mt-0.5 block text-xs font-medium text-attention';

  /** Lets a domain break before its dots instead of anywhere. */
  const breakable = (text) =>
    text
      .split(/(?=\.)/)
      .flatMap((part, i) => (i > 0 ? [document.createElement('wbr'), part] : [part]));

  function tableRow(row) {
    const pick = (spot) => {
      const button = element(
        'button',
        'cursor-pointer rounded-sm text-left break-words underline decoration-border underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
        ...breakable(nameOf(spot)),
      );
      button.type = 'button';
      button.addEventListener('click', () => choose(spot));
      return button;
    };
    const below = 'mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground';
    const origin =
      row.country === OTHERS
        ? words.tooMany
        : [look.country(row.country), row.provider].filter(Boolean).join(', ');
    const cell = 'p-2 align-top';
    const service = element('span', 'block', pick({ key: 'to', id: row.to }));
    const { name, logo } = content.services[row.to] ?? {};
    if (logo) {
      const image = element(
        'img',
        'mr-2 inline-block size-5 rounded object-contain align-text-bottom',
      );
      image.src = `/logos/${logo}`;
      image.alt = '';
      service.prepend(image);
    }
    return element(
      'tr',
      '',
      element(
        'td',
        cell,
        row.from ? pick({ key: 'from', id: row.from }) : words.otherAddresses,
        element('span', below, origin),
        ...(row.listed ? [element('span', listedLook, words.listed)] : []),
      ),
      element(
        'td',
        cell,
        service,
        ...(name ? [element('span', `${below} wrap-anywhere`, row.to)] : []),
        element(
          'span',
          below,
          element('span', `size-2 rounded-full ${dotLooks[row.kind]}`),
          words.kinds[row.kind],
        ),
      ),
      element('td', `${cell} text-right tabular-nums`, look.number(countOf(row))),
    );
  }

  const range = () => (hour ? `${times[hour - 1]} – ${times[hour]}` : words.wholeDay);

  function update() {
    for (const button of $('views').children)
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    $('zoom').hidden = !views[view].zooms;
    const located = data.countries.some((code) => world.places[code]);
    $('hint').textContent =
      view === 'globe' && !located && data.rows.length > 0 ? words.noOrigins : words.hints[view];

    const rows = data.rows.filter((row) => matches(row, chosen));
    for (const button of $('kinds').children) {
      const { kind } = button.dataset;
      button.setAttribute('aria-pressed', String(shown[kind]));
      const lines = d3.sum(rows, (row) => (row.kind === kind ? linesAt(row, hour) : 0));
      button.lastElementChild.textContent = look.number(lines);
    }

    const inHour = bars.map((_, i) =>
      barKinds.map((kind) =>
        shown[kind] ? d3.sum(rows, (row) => (row.kind === kind ? row.hours[i] : 0)) : 0,
      ),
    );
    const highest = d3.max(inHour, (parts) => d3.sum(parts)) || 1;
    bars.forEach((bar, i) => {
      bar.toggleAttribute('data-on', !hour || hour === i + 1);
      inHour[i].forEach((lines, k) => {
        bar.children[k].style.height = `${(lines / highest) * 52}px`;
      });
    });

    $('hour').value = String(hour);
    $('hour').setAttribute('aria-valuetext', range());
    $('clock').textContent = hour ? times[hour - 1] : words.wholeDay;
    $('play').toggleAttribute('data-playing', playing);
    $('play').setAttribute('aria-label', playing ? words.pause : words.play);

    $('chosen').textContent = `${chosen ? nameOf(chosen) : words.all}, ${range()}`;
    $('clear').hidden = !chosen;
    const address =
      chosen?.key === 'from' && /^\d+(\.\d+){3}$|^[\da-f.]*:[\da-f:.]+$/i.test(chosen.id);
    $('about').hidden = !address;
    if (address) $('about').firstElementChild.href = `/addresses/${chosen.id}`;
    // Single addresses first; what is only added up says less.
    const counted = rows
      .filter((row) => countOf(row) > 0)
      .sort((a, b) => (a.from === '') - (b.from === '') || countOf(b) - countOf(a));
    const listed = counted.slice(0, showAll ? mostRows : fewRows);
    const body = document.querySelector('tbody');
    body.replaceChildren(...listed.map(tableRow));
    if (listed.length === 0) {
      const cell = element('td', 'p-2 text-muted-foreground', words.nothing);
      cell.colSpan = 3;
      body.append(element('tr', '', cell));
    }
    $('more').parentElement.hidden = counted.length <= fewRows;
    $('more').firstElementChild.textContent = showAll
      ? words.fewer
      : words.everything.replace('{}', look.number(Math.min(mostRows, counted.length)));
    $('cut').textContent =
      showAll && counted.length > mostRows
        ? words.firstOnly.replace('{}', look.number(mostRows))
        : '';
  }

  function show(name) {
    view = Object.hasOwn(views, name) ? name : 'globe';
    dots = [];
    pointed = undefined;
    light();
    $('tip').hidden = true;
    resize();
    update();
  }
  $('views').addEventListener('click', (event) => {
    const name = event.target.closest('button')?.dataset.view;
    if (!name) return;
    history.replaceState(null, '', `#${name}`);
    show(name);
  });
  addEventListener('hashchange', () => show(location.hash.slice(1)));
  $('kinds').addEventListener('click', (event) => {
    const kind = event.target.closest('button')?.dataset.kind;
    if (!kind) return;
    shown[kind] = !shown[kind];
    if (!KINDS.some((one) => shown[one])) shown[kind] = true;
    views[view].fit?.();
    update();
  });
  $('play').addEventListener('click', () => {
    playing = !playing;
    sinceHour = 0;
    if (playing && !hour) hour = 1;
    update();
  });
  $('hour').addEventListener('input', () => {
    playing = false;
    hour = Number($('hour').value);
    update();
  });
  $('clear').addEventListener('click', () => choose(undefined));
  $('more').addEventListener('click', () => {
    showAll = !showAll;
    update();
  });
  $('closer').addEventListener('click', () => views[view].zoomBy(1.4));
  $('farther').addEventListener('click', () => views[view].zoomBy(1 / 1.4));

  // Mouse and finger on the graph

  const placeOf = ({ clientX, clientY }) => {
    const box = canvas.getBoundingClientRect();
    return [clientX - box.left, clientY - box.top];
  };
  function find([x, y]) {
    let nearest;
    let distance = Infinity;
    for (const { key, id, box, ...spot } of spots) {
      if (box) {
        if (x > box[0] && x < box[2] && y > box[1] && y < box[3]) return { key, id };
        continue;
      }
      const away = Math.hypot(x - spot.x, y - spot.y);
      if (away < Math.max(spot.radius, 16) && away < distance)
        [nearest, distance] = [{ key, id }, away];
    }
    return nearest ?? views[view].find?.(x, y);
  }

  function showTip(spot, [x, y]) {
    const tip = $('tip');
    tip.hidden = !spot;
    if (!spot) return;
    const rows = data.rows.filter((row) => matches(row, spot));
    const lines = [element('strong', 'block', nameOf(spot))];
    if (spot.key === 'from')
      lines.push(
        element(
          'div',
          'text-muted-foreground',
          [look.country(rows[0].country), rows[0].provider].filter(Boolean).join(', '),
        ),
      );
    if (spot.key === 'from' && rows[0].listed)
      lines.push(element('div', 'font-medium text-attention', words.listed));
    for (const kind of KINDS) {
      const count = d3.sum(rows, (row) => (row.kind === kind ? countOf(row) : 0));
      if (count) lines.push(element('div', '', `${look.number(count)} ${words.kindsLong[kind]}`));
    }
    tip.replaceChildren(...lines);
    const left = Math.max(4, Math.min(width - tip.offsetWidth - 4, x + 14));
    const below = y + tip.offsetHeight + 20 < height;
    const top = below ? y + 16 : Math.max(4, y - tip.offsetHeight - 12);
    tip.style.transform = `translate(${left}px, ${top}px)`;
  }

  let press;
  // A finger on a circle moves it; anywhere else it still scrolls the page.
  canvas.addEventListener(
    'touchstart',
    (event) => {
      if (views[view].grab && find(placeOf(event.touches[0]))) event.preventDefault();
    },
    { passive: false },
  );
  canvas.addEventListener('pointerdown', (event) => {
    const place = placeOf(event);
    press = { start: place, last: place, spot: find(place), moved: false };
    if (press.spot) views[view].grab?.(press.spot);
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const place = placeOf(event);
    if (press) {
      const [dx, dy] = [place[0] - press.last[0], place[1] - press.last[1]];
      press.moved ||= Math.hypot(place[0] - press.start[0], place[1] - press.start[1]) > 5;
      if (press.moved) {
        $('tip').hidden = true;
        if (views[view].drag) {
          point(undefined);
          views[view].drag(dx, dy);
        }
        views[view].move?.(...place);
      }
      press.last = place;
      return;
    }
    if (event.pointerType !== 'mouse') return;
    const spot = find(place);
    point(spot);
    canvas.style.cursor = spot ? 'pointer' : views[view].drag ? 'grab' : '';
    showTip(spot, place);
  });
  const release = (event) => {
    if (!press) return;
    views[view].release?.();
    if (event.type === 'pointerup' && !press.moved) {
      choose(press.spot);
      showTip(chosen && press.spot, press.start);
    }
    press = undefined;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', () => {
    if (press) return;
    point(undefined);
    $('tip').hidden = true;
  });

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => brush.recolour());
  new IntersectionObserver((entries) => (onScreen = entries.at(-1).isIntersecting)).observe(canvas);
  new ResizeObserver(() => {
    if ($('stage').clientWidth !== width) resize();
  }).observe($('stage'));

  if (content.problems.length > 0) {
    $('problems').hidden = false;
    $('problem-list').append(...content.problems.map((one) => element('li', 'wrap-anywhere', one)));
  }
  show(location.hash.slice(1));
  requestAnimationFrame(frame);
}

const [content, world] = await Promise.all([load('/map.json'), load('/map/world.json')]).catch(
  () => [],
);
if (content) {
  $('status').hidden = true;
  start(content, world);
} else {
  $('status').textContent = $('stage').dataset.failed;
}
