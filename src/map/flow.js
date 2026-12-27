// The view "Flow": from the origins through the firewall to the services.
/* global d3 */
import { FIREWALL } from './scene.js';

const rowHeight = 30;
const gap = 8;

function curve(x0, y0, x1, y1, t) {
  const middle = (x0 + x1) / 2;
  const u = 1 - t;
  return {
    x: u * u * u * x0 + 3 * u * u * t * middle + 3 * u * t * t * middle + t * t * t * x1,
    y: u * u * u * y0 + 3 * u * u * t * y0 + 3 * u * t * t * y1 + t * t * t * y1,
  };
}

export function createFlow({ data, look, weightAt, countOf }) {
  const links = data.byOrigin;
  const order = [...data.services, FIREWALL];
  const place = (link) => order.indexOf(link.service);
  const from = (link) => data.origins.indexOf(link.origin);
  const byService = links.toSorted((a, b) => place(a) - place(b) || from(a) - from(b));
  const linksOf = {
    origin: d3.group(byService, (link) => link.origin),
    service: d3.group(byService, (link) => link.service),
  };
  let width = 1;
  let height = 1;
  /** How many pixels thick a weight of 1 is. */
  let scale = 1;
  let left;
  let right;
  let middle;

  /** Makes the links as thick as they can be without outgrowing the graph at any hour. */
  function fit() {
    const hours = links[0]?.hours.length ?? 0;
    const sums = (key, ids) =>
      d3
        .range(hours + 1)
        .map((hour) =>
          ids.map((id) => d3.sum(linksOf[key].get(id) ?? [], (link) => weightAt(link, hour))),
        );
    const origins = sums('origin', data.origins);
    const services = sums('service', data.services);
    const tall = (all, by) =>
      d3.max(all, (some) => d3.sum(some, (sum) => Math.max(rowHeight, sum * by) + gap)) ?? 0;
    let [low, high] = [0, 400];
    for (let i = 0; i < 9; i++) {
      scale = (low + high) / 2;
      if (tall(origins, scale) < height - 50 && tall(services, scale) < height - 90) low = scale;
      else high = scale;
    }
    scale = low;
  }

  function column(key, ids, end) {
    const rows = ids.map((id) => {
      const some = linksOf[key].get(id) ?? [];
      const thick = d3.sum(some, (link) => link.weight) * scale;
      return { id, links: some, thick, tall: Math.max(rowHeight, thick) };
    });
    let y = (height - d3.sum(rows, (row) => row.tall + gap) + gap) / 2 + 10;
    for (const row of rows) {
      row.centre = y + row.tall / 2;
      row.top = row.centre - row.thick / 2;
      let next = row.top;
      for (const link of row.links) {
        link[end] = next + (link.weight * scale) / 2;
        next += link.weight * scale;
      }
      y += row.tall + gap;
    }
    return rows;
  }

  function arrange() {
    const small = width < 600;
    left = { x: small ? 88 : 170, rows: column('origin', data.origins, 'startY') };
    right = { x: width - (small ? 96 : 225), rows: column('service', data.services, 'endY') };
    const between = 18;
    const tall = d3.sum(links, (link) => link.weight) * scale + between;
    let y = (height - tall) / 2 + 10;
    middle = { x: width * (small ? 0.5 : 0.52), top: y, bottom: y + tall };
    let blocked = false;
    for (const link of byService) {
      if (link.service === FIREWALL && !blocked) {
        y += between;
        blocked = true;
      }
      link.middleY = y + (link.weight * scale) / 2;
      y += link.weight * scale;
    }
  }

  function position(link, t, lane) {
    const shift = lane * link.weight * scale * 0.8;
    const start = [left.x + 8, link.startY];
    const point =
      link.service === FIREWALL
        ? curve(...start, middle.x - 6, link.middleY, t)
        : t < 0.5
          ? curve(...start, middle.x, link.middleY, t * 2)
          : curve(middle.x, link.middleY, right.x - 8, link.endY, t * 2 - 1);
    return { x: point.x, y: point.y + shift };
  }

  function drawLinks({ g, colours }) {
    const ribbon = (x0, y0, x1, y1) => {
      const half = (x0 + x1) / 2;
      g.beginPath();
      g.moveTo(x0, y0);
      g.bezierCurveTo(half, y0, half, y1, x1, y1);
      g.stroke();
    };
    for (const link of links) {
      if (link.weight < 0.005) continue;
      g.lineWidth = Math.max(1, link.weight * scale - 1);
      g.strokeStyle = colours[link.kind];
      g.globalAlpha = link.lit ? 0.3 : 0.05;
      ribbon(left.x + 8, link.startY, middle.x, link.middleY);
      if (link.service !== FIREWALL) ribbon(middle.x, link.middleY, right.x - 8, link.endY);
    }
    g.globalAlpha = 1;
  }

  function drawRow(brush, row, isOrigin) {
    const { g, colours } = brush;
    const small = width < 600;
    const live = row.links.some((link) => link.lit && link.weight > 0.005);
    g.globalAlpha = live ? 1 : 0.35;
    g.fillStyle = colours.ink;
    g.beginPath();
    g.roundRect(isOrigin ? left.x : right.x - 8, row.top, 8, Math.max(2, row.thick), 2);
    g.fill();
    const tile = small ? 24 : 30;
    const x = isOrigin ? left.x - 8 : right.x + 8 + tile + (small ? 6 : 12);
    const align = isOrigin ? 'right' : 'left';
    const room = isOrigin ? x - 4 : width - x - 4;
    if (!isOrigin) brush.tile(row.id, right.x + 8 + tile / 2, row.centre, tile);
    const name = isOrigin ? look.country(row.id) : look.service(row.id, small);
    brush.text(name, x, row.centre - 8, { size: small ? 12 : 14, align, width: room });
    const count = look.number(d3.sum(row.links, countOf));
    brush.text(count, x, row.centre + 8, { weight: 400, colour: colours.quiet, align });
    g.globalAlpha = 1;
    const box = isOrigin
      ? [0, row.centre - 19, left.x + 12, row.centre + 19]
      : [right.x - 12, row.centre - 19, width, row.centre + 19];
    return { key: isOrigin ? 'origin' : 'service', id: row.id, box };
  }

  return {
    links,
    position,
    // Those that end at the firewall have half the way.
    speed: (link) => (link.service === FIREWALL ? 2 : 1),
    fit,

    resize(w, h) {
      [width, height] = [w, h];
      fit();
    },

    draw(brush, drawDots) {
      const { g, colours } = brush;
      arrange();
      drawLinks(brush);
      drawDots();
      g.fillStyle = colours.ink;
      g.beginPath();
      g.roundRect(middle.x - 3, middle.top - 6, 6, middle.bottom - middle.top + 12, 3);
      g.fill();
      brush.tile(FIREWALL, middle.x, middle.top - 20, 28);
      brush.text(look.service(FIREWALL), middle.x + 20, middle.top - 20, { halo: true });
      return [
        ...(linksOf.service.has(FIREWALL)
          ? [{ key: 'service', id: FIREWALL, x: middle.x, y: middle.top - 20, radius: 22 }]
          : []),
        ...left.rows.map((row) => drawRow(brush, row, true)),
        ...right.rows.map((row) => drawRow(brush, row, false)),
      ];
    },
  };
}
