// The view "Globe": connections fly from their country to the own one.
/* global d3 */
import { FIREWALL, LAN, strongest } from './scene.js';

const tilt = -28;

export function createGlobe({ data, world, home, look, calm, countOf }) {
  const at = world.places[home];
  const projection = d3.geoOrthographic().clipAngle(90);
  const graticule = d3.geoGraticule10();
  const placed = data.countries.filter((code) => world.places[code]);
  const ways = new Map(
    placed.map((code) => [
      code,
      {
        along: d3.geoInterpolate(world.places[code], at),
        distance: d3.geoDistance(world.places[code], at),
      },
    ]),
  );
  const linksOf = d3.group(data.byCountry, (link) => link.country);
  let rotation = [-at[0], tilt];
  let zoom = 1;
  let swaying = !calm.matches;
  let swayed = 0;
  let radius = 1;
  let width = 1;
  let height = 1;
  let turn = d3.geoRotation(rotation);

  /** A point above the ground on the canvas; undefined if the globe hides it. */
  function lift(point, altitude) {
    const [longitude, latitude] = turn(point).map((degrees) => (degrees * Math.PI) / 180);
    const x = radius * Math.cos(latitude) * Math.sin(longitude) * altitude;
    const y = -radius * Math.sin(latitude) * altitude;
    const front = Math.cos(latitude) * Math.cos(longitude) > 0;
    if (!front && Math.hypot(x, y) <= radius) return undefined;
    return { x: width / 2 + x, y: height / 2 + y, front };
  }

  function position(link, t, lane) {
    if (link.country === LAN || link.country === home) {
      const centre = lift(at, 1);
      if (!centre?.front) return undefined;
      // The home network circles around the home. From the own country, dots come in from close
      // by; a line would seem to begin in another country.
      const own = link.country === LAN;
      const angle = own ? (t + lane) * 2 * Math.PI : lane * 2 * Math.PI;
      const away = own ? 20 : 20 + 22 * (1 - t);
      return { x: centre.x + Math.cos(angle) * away, y: centre.y + Math.sin(angle) * away };
    }
    const way = ways.get(link.country);
    if (!way) return undefined;
    const top =
      Math.min(0.45, way.distance * 0.32) * (1 + (data.services.indexOf(link.service) + 1) * 0.05);
    return lift(way.along(t), 1 + Math.sin(Math.PI * t) * top);
  }

  function label(brush, boxes, text, x, y, always) {
    brush.font(13, 600);
    const wide = brush.g.measureText(text).width;
    const box = [x - wide / 2 - 3, y - 9, x + wide / 2 + 3, y + 9];
    const taken = boxes.some(
      (one) => box[0] < one[2] && one[0] < box[2] && box[1] < one[3] && one[1] < box[3],
    );
    if (taken && !always) return;
    boxes.push(box);
    brush.text(text, x, y, { align: 'center', halo: true });
  }

  /** How many lines come from a place, as a text that can be picked. */
  function counted(brush, code, x, y, align) {
    const links = linksOf.get(code) ?? [];
    const lines = d3.sum(links, countOf);
    if (lines === 0) return undefined;
    const text = `${look.country(code)}: ${look.number(lines)}`;
    brush.g.globalAlpha = links.some((link) => link.lit) ? 1 : 0.35;
    brush.text(text, x, y, { size: 12, weight: 500, align, halo: true });
    brush.g.globalAlpha = 1;
    const wide = brush.g.measureText(text).width;
    const start = align === 'center' ? x - wide / 2 : x;
    return { key: 'country', id: code, box: [start - 4, y - 9, start + wide + 4, y + 9] };
  }

  function drawLand(brush, path) {
    const { g, colours } = brush;
    const [x, y] = [width / 2, height / 2];
    const glow = g.createRadialGradient(x, y, radius * 0.96, x, y, radius * 1.14);
    glow.addColorStop(0, colours.reached);
    glow.addColorStop(1, 'transparent');
    g.globalAlpha = 0.22;
    brush.disc(x, y, radius * 1.14, glow);
    g.globalAlpha = 1;
    brush.disc(x, y, radius, colours.sea);
    g.beginPath();
    path(graticule);
    g.strokeStyle = colours.line;
    g.lineWidth = 0.6;
    g.stroke();
    for (const shape of world.shapes) {
      g.beginPath();
      path(shape);
      g.fillStyle = colours.land;
      g.fill();
      const links = linksOf.get(shape.code);
      const top = links && strongest(links);
      if (top && top.weight > 0.01) {
        g.globalAlpha = (links.some((link) => link.lit) ? 1 : 0.25) * (0.12 + top.weight * 0.6);
        g.fillStyle = colours[top.kind];
        g.fill();
        g.globalAlpha = 1;
      }
      g.strokeStyle = colours.card;
      g.stroke();
    }
  }

  function drawWays({ g, colours }) {
    for (const link of data.byCountry) {
      if (link.weight < 0.01 || link.country === home || !ways.has(link.country)) continue;
      g.globalAlpha = link.lit ? 0.4 : 0.05;
      g.strokeStyle = colours[link.kind];
      g.lineWidth = 0.8 + link.weight * 4;
      g.beginPath();
      let drawing = false;
      for (let i = 0; i <= 40; i++) {
        const point = position(link, i / 40);
        if (point) g[drawing ? 'lineTo' : 'moveTo'](point.x, point.y);
        drawing = point !== undefined;
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  return {
    links: data.byCountry,
    position,
    zooms: true,

    resize(w, h) {
      [width, height] = [w, h];
    },

    zoomBy(factor) {
      zoom = Math.max(1, Math.min(6, zoom * factor));
      if (factor > 1) {
        swaying = false;
        if (zoom > 1.5) rotation = [-at[0], -at[1] + 6];
      }
    },

    drag(dx, dy) {
      swaying = false;
      const degrees = 57 / radius;
      const latitude = Math.max(-75, Math.min(75, rotation[1] - dy * degrees));
      rotation = [rotation[0] + dx * degrees, latitude];
    },

    step(seconds, pointed) {
      if (!swaying || pointed) return;
      swayed += seconds;
      rotation = [-at[0] + Math.sin(swayed / 7) * 62, tilt];
    },

    draw(brush, drawDots) {
      const { g, colours } = brush;
      radius = Math.min(width, height) * 0.43 * zoom;
      projection
        .rotate(rotation)
        .translate([width / 2, height / 2])
        .scale(radius);
      turn = d3.geoRotation(rotation);
      drawLand(brush, d3.geoPath(projection, g));
      drawWays(brush);
      drawDots();

      const spots = [];
      const boxes = [];
      const centre = lift(at, 1);
      const homeSeen = centre?.front;
      if (homeSeen)
        boxes.push(
          [centre.x - 16, centre.y - 16, centre.x + 16, centre.y + 16],
          [centre.x - 75, centre.y + 15, centre.x + 75, centre.y + 71],
        );
      for (const code of placed) {
        const point = lift(world.places[code], 1);
        const links = linksOf.get(code);
        const top = strongest(links);
        if (!point?.front || code === home || top.weight < 0.01) continue;
        if (homeSeen && Math.hypot(point.x - centre.x, point.y - centre.y) < 22) continue;
        g.globalAlpha = links.some((link) => link.lit) ? 1 : 0.3;
        brush.disc(point.x, point.y, 5.5, colours.card);
        brush.disc(point.x, point.y, 4, colours[top.kind]);
        label(brush, boxes, look.country(code), point.x, point.y - 14);
        g.globalAlpha = 1;
        spots.push({ key: 'country', id: code, x: point.x, y: point.y, radius: 16 });
      }
      if (homeSeen) {
        brush.tile(FIREWALL, centre.x, centre.y, 26);
        label(brush, boxes, look.home, centre.x, centre.y + 30, true);
        let y = centre.y + 47;
        for (const code of [LAN, home]) {
          const spot = counted(brush, code, centre.x, y, 'center');
          if (!spot) continue;
          spots.push(spot);
          y += 17;
        }
        if (linksOf.has(home))
          spots.push({ key: 'country', id: home, x: centre.x, y: centre.y, radius: 20 });
      }
      // What has no place on the globe, so that nothing seems to be missing.
      let y = height - 18;
      for (const code of data.countries.filter((one) => one !== LAN && !world.places[one])) {
        const spot = counted(brush, code, 16, y, 'left');
        if (!spot) continue;
        spots.push(spot);
        y -= 18;
      }
      return spots;
    },

    /** The country at a place without a dot. */
    find(x, y) {
      if (Math.hypot(x - width / 2, y - height / 2) > radius) return undefined;
      const point = projection.invert([x, y]);
      const shape = world.shapes.find((one) => linksOf.has(one.code) && d3.geoContains(one, point));
      return shape && { key: 'country', id: shape.code };
    },
  };
}
