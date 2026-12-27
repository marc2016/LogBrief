// Leaves out known devices and addresses, already in Loki, so that totals and top lists
// are right without them.
import { isIP } from 'node:net';
import { isNetwork, type Known, networkList, type Query, queryFields } from './config.ts';
import { isListed } from './privacy.ts';

function differs(field: string, values: string[]): string {
  const networks = values.filter(isNetwork);
  const parts = values.map((value) =>
    isNetwork(value) ? `${field} != ip("${value}")` : `${field} != ${JSON.stringify(value)}`,
  );
  const all = parts.length > 1 ? `(${parts.join(' and ')})` : parts[0]!;
  // Loki drops lines without the field when it compares networks; they have to stay.
  return networks.length > 0 ? `${field} = "" or ${all}` : all;
}

/** LogQL that leaves out the known entries that apply to a query, or an empty text. */
export function knownFilter(query: Query, known: readonly Known[]): string {
  const fields = queryFields(query);
  return [...(query.known ?? []), ...known]
    .filter(
      (entry) =>
        (entry.queries?.includes(query.name) ?? true) &&
        Object.keys(entry.match).every((field) => fields.includes(field)),
    )
    .map((entry) => {
      // A line stays if any of the fields differs.
      const conditions = Object.entries(entry.match).map(([field, values]) =>
        differs(field, values),
      );
      return `| (${conditions.join(' or ')})`;
    })
    .join(' ');
}

const matches = (expected: string, value: string) =>
  isNetwork(expected) && isIP(value) > 0
    ? isListed(networkList([expected]), value)
    : expected === value;

/** Whether all lines with these values, by the name of their field, are left out of a query. */
export function isKnown(
  query: Query,
  values: ReadonlyMap<string, string>,
  known: readonly Known[],
): boolean {
  return [...(query.known ?? []), ...known].some(
    (entry) =>
      (entry.queries?.includes(query.name) ?? true) &&
      Object.entries(entry.match).every(([field, expected]) => {
        const value = values.get(field);
        return value !== undefined && expected.some((one) => matches(one, value));
      }),
  );
}
