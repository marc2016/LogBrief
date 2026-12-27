// Writes src/logos.json: the logos that the catalog in src/services.ts names, taken from
// Simple Icons. Run it with `npm run logos`.
import { writeFileSync } from 'node:fs';
import * as icons from 'simple-icons';
import type { SimpleIcon } from 'simple-icons';
import { catalog, type Logo } from '../src/services.ts';

const all = new Map(
  Object.values(icons).flatMap((icon): [string, SimpleIcon][] =>
    'slug' in icon ? [[icon.slug, icon]] : [],
  ),
);
const logos: Record<string, Logo> = {};
for (const [name, logo] of catalog) {
  if (!logo) continue;
  const icon = all.get(logo);
  if (!icon) throw new Error(`${name}: Simple Icons has no ${logo}`);
  // Those under another licence than the CC0 of Simple Icons would need their own notices.
  if (icon.license && icon.license.type !== 'CC0-1.0')
    throw new Error(`${name}: the logo is under ${icon.license.type}`);
  logos[logo] = { color: icon.hex, path: icon.path };
}
writeFileSync(
  new URL('../src/logos.json', import.meta.url),
  `${JSON.stringify(logos, undefined, 2)}\n`,
);
