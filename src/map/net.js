// The view "Net": single addresses around the services that they connect to.
/* global d3 */
import { FIREWALL, LAN, OTHERS, strongest } from './scene.js';

export function createNet({ data, look }) {
  const links = data.byAddress;
  const linksOf = {
    from: d3.group(links, (link) => link.from),
    service: d3.group(links, (link) => link.service),
  };
  const peak =
    d3.max([...linksOf.from.values()], (some) => d3.sum(some, (link) => link.total)) || 1;
  const nodes = [
    ...[...linksOf.service].map(([id, some]) => ({ key: 'service', id, links: some, radius: 24 })),
    ...[...linksOf.from].map(([id, some]) => ({
      key: 'from',
      id,
      links: some,
      country: some[0].country,
      listed: some[0].listed,
      radius: 12 + 9 * Math.sqrt(d3.sum(some, (link) => link.total) / peak),
    })),
  ];
  const nodeOf = {
    from: new Map(nodes.filter(({ key }) => key === 'from').map((node) => [node.id, node])),
    service: new Map(nodes.filter(({ key }) => key === 'service').map((node) => [node.id, node])),
  };
  let width = 1;
  let height = 1;
  let forces;
  let held;

  const between = (value, least, most) => Math.max(least, Math.min(most, value));
  function stayInside() {
    for (const node of nodes) {
      node.x = between(node.x, node.radius + 24, width - node.radius - 24);
      node.y = between(node.y, node.radius + 8, height - node.radius - 26);
    }
  }

  return {
    links,

    position(link, t, lane) {
      const a = nodeOf.from.get(link.from);
      const b = nodeOf.service.get(link.service);
      const shift = lane * link.weight * 6;
      return { x: a.x + (b.x - a.x) * t + shift, y: a.y + (b.y - a.y) * t + shift };
    },

    resize(w, h) {
      [width, height] = [w, h];
      const small = width < 600;
      nodes.forEach((node, i) => {
        const inner = node.key === 'service' ? 0.2 : 0.4;
        node.x = width / 2 + Math.cos(i * 2.4) * width * inner;
        node.y = height / 2 + Math.sin(i * 2.4) * height * inner;
        node.vx = node.vy = 0;
      });
      const pulls = links.map((link) => ({
        source: nodeOf.from.get(link.from),
        target: nodeOf.service.get(link.service),
      }));
      forces = d3
        .forceSimulation(nodes)
        .force(
          'links',
          d3
            .forceLink(pulls)
            .distance(small ? 62 : 105)
            .strength(0.35),
        )
        .force('apart', d3.forceManyBody().strength(small ? -190 : -480))
        .force(
          'collide',
          d3.forceCollide((node) => node.radius + (node.key === 'service' ? 16 : 5)),
        )
        .force('x', d3.forceX(width / 2).strength(small ? 0.13 : 0.05))
        .force('y', d3.forceY(height / 2).strength(small ? 0.06 : 0.12))
        .stop();
      forces.tick(260);
      stayInside();
    },

    grab(spot) {
      held = nodeOf[spot.key]?.get(spot.id);
    },
    move(x, y) {
      if (!held) return;
      [held.fx, held.fy] = [x, y];
      forces.alphaTarget(0.25).alpha(Math.max(forces.alpha(), 0.25));
    },
    release() {
      if (!held) return;
      held.fx = held.fy = null;
      forces.alphaTarget(0);
      held = undefined;
    },

    draw(brush, drawDots) {
      const { g, colours } = brush;
      if (held || forces.alpha() > 0.005) {
        forces.tick();
        stayInside();
      }
      for (const link of links) {
        if (link.weight < 0.005) continue;
        const a = nodeOf.from.get(link.from);
        const b = nodeOf.service.get(link.service);
        g.globalAlpha = link.lit ? 0.45 : 0.06;
        g.strokeStyle = colours[link.kind];
        g.lineWidth = 1 + link.weight * 8;
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      }
      g.globalAlpha = 1;
      drawDots();
      for (const node of nodes) {
        const live = node.links.some((link) => link.lit && link.weight > 0.005);
        if (node.key === 'from') {
          brush.disc(node.x, node.y, node.radius + 2, colours.card);
          g.globalAlpha = live ? 1 : 0.22;
          brush.disc(node.x, node.y, node.radius, colours.card);
          g.lineWidth = 2.5;
          g.strokeStyle = colours[strongest(node.links).kind];
          g.stroke();
          const size = node.country === LAN ? 10 : 12;
          brush.text(node.country || '?', node.x, node.y + 0.5, { size, align: 'center' });
          if (node.listed) {
            const [x, y] = [node.x + node.radius * 0.95, node.y - node.radius * 0.95];
            brush.disc(x, y, 8, colours.ink);
            brush.text('!', x, y + 0.5, { size: 11, align: 'center', colour: colours.card });
          }
        } else {
          g.globalAlpha = live ? 1 : 0.35;
          brush.tile(node.id, node.x, node.y, node.radius * 2 - 4);
          const name = look.service(node.id, node.id !== FIREWALL && node.id !== OTHERS);
          brush.text(name, node.x, node.y + 34, { align: 'center', halo: true, width: 110 });
        }
        g.globalAlpha = 1;
      }
      return nodes.map(({ key, id, x, y, radius }) => ({ key, id, x, y, radius: radius + 6 }));
    },
  };
}
