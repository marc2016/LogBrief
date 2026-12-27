// Writes the files of the map that come from others: d3 and the outlines of the countries.
//
//   npm install --no-save world-atlas@2.0.2 topojson-client@3.1.0 i18n-iso-countries@7.14.0
//   npm run map
//
// Without these three packages only d3 is written. The outlines are those of Natural Earth.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const target = (name: string) => new URL(`../src/map/${name}`, import.meta.url);

copyFileSync(new URL('./d3.min.js', import.meta.resolve('d3')), target('d3.min.js'));

interface Shape {
  id?: string;
  properties: { name: string };
  geometry: { type: string; coordinates: unknown };
}

type Position = [longitude: number, latitude: number];

let numbers: [code: string, three: string, number: string][];
try {
  numbers = require('i18n-iso-countries/codes.json');
} catch {
  console.log('Wrote d3. The packages for the outlines are not installed.');
  process.exit();
}
const { feature } = require('topojson-client');
const shapesOf = (scale: string): Shape[] => {
  const atlas = JSON.parse(
    readFileSync(require.resolve(`world-atlas/countries-${scale}.json`), 'utf8'),
  );
  return feature(atlas, atlas.objects.countries).features;
};

const codes = new Map(numbers.map(([code, , number]) => [Number(number), code]));
const codeOf = ({ id, properties }: Shape) =>
  properties.name === 'Kosovo' ? 'XK' : codes.get(Number(id ?? -1));

const rounded = (value: unknown, digits: number): unknown =>
  Array.isArray(value)
    ? value.map((one) => rounded(one, digits))
    : Number((value as number).toFixed(digits));

/** The middle of the biggest part, so that islands far away do not move it. */
function middle(d3: any, { geometry }: Shape): Position {
  const parts = (
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  ) as unknown[];
  const polygons = parts.map((coordinates) => ({ type: 'Polygon', coordinates }));
  const biggest = polygons.reduce((a, b) => (d3.geoArea(b) > d3.geoArea(a) ? b : a));
  return rounded(d3.geoCentroid(biggest), 1) as Position;
}

const d3 = await import('d3' as string);
const places = Object.fromEntries(
  shapesOf('50m')
    .flatMap((shape) => {
      const code = codeOf(shape);
      return code ? [[code, middle(d3, shape)] as const] : [];
    })
    .sort(([a], [b]) => (a < b ? -1 : 1)),
);
const shapes = shapesOf('110m').map((shape) => ({
  code: codeOf(shape) ?? '',
  type: shape.geometry.type,
  coordinates: rounded(shape.geometry.coordinates, 2),
}));
writeFileSync(target('world.json'), `${JSON.stringify({ places, shapes })}\n`);
console.log(`Wrote d3, ${shapes.length} outlines and ${Object.keys(places).length} places.`);
