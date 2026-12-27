// Says in which country a public address is and who its provider is. Both come from public
// lists that are kept in the data directory, so nobody is told which addresses are looked up.
import { isIP } from 'node:net';
import { Reader, type Response } from 'mmdb-lib';
import { clean } from './clean.ts';
import { PublicList } from './lists.ts';
import { isInternal } from './privacy.ts';
import { type Language, texts } from './texts.ts';

export interface Origin {
  /** ISO 3166, such as DE. */
  country?: string | undefined;
  provider?: string | undefined;
  /** It is the address of the own connection; the rest is not needed then. */
  own?: boolean | undefined;
  /** It is on the list of known attackers. */
  listed?: boolean | undefined;
}

export type FindOrigin = (address: string) => Origin | undefined;

// Built every day by https://github.com/sapics/ip-location-db from public routing data, and in
// the public domain (PDDL).
const source = 'https://github.com/sapics/ip-location-db/releases/download/latest';

const listOf = (file: string, about: string) => ({
  file,
  list: new PublicList<Reader<Response>>({
    folder: 'origins',
    file,
    url: `${source}/${file}`,
    about,
    refreshAfter: 7 * 86_400_000,
    read: (content) => new Reader(content),
  }),
});
const countryList = listOf('user-country.mmdb', 'the countries of addresses');
const providerList = listOf('iptoasn-asn.mmdb', 'the providers of addresses');
const lists = [countryList, providerList];

/** Gets the lists if they are missing or older than a week. An old one is better than none. */
export async function updateOrigins(
  directory: string,
  log: (message: string) => void,
  from = source,
): Promise<void> {
  for (const { file, list } of lists) await list.update(directory, log, `${from}/${file}`);
}

/** The same between the reports: after a failure, it waits a little before it tries again. */
export async function watchOrigins(
  directory: string,
  log: (message: string) => void,
  from = source,
): Promise<void> {
  for (const { file, list } of lists) await list.watch(directory, log, `${from}/${file}`);
}

/** Why a list is missing; undefined if all are there or still on their way. */
export function originsFailure(directory: string): string | undefined {
  for (const { list } of lists) {
    const failure = list.failure(directory);
    if (failure && !list.newest(directory)) return failure;
  }
  return undefined;
}

/** Looks up addresses in the lists of a data directory, as far as they are there. */
export function originsIn(directory: string): FindOrigin {
  const countries = countryList.list.newest(directory)?.content;
  const providers = providerList.list.newest(directory)?.content;
  const get = (reader: Reader<Response> | undefined, address: string, name: string): string => {
    try {
      const value = (reader?.get(address) as Record<string, unknown> | null | undefined)?.[name];
      return typeof value === 'string' ? value : '';
    } catch {
      return ''; // The list is damaged at this place.
    }
  };
  return (address) => {
    if (!isIP(address) || address.includes('%') || isInternal(address)) return undefined;
    const country = get(countries, address, 'country_code');
    // "DTAG Deutsche Telekom AG" and "GOOGLE - Google LLC" begin with the name of the network.
    const provider = clean(
      get(providers, address, 'autonomous_system_organization').replace(/^\S+ (- )?(?=\S)/, ''),
      40,
    );
    if (!/^[A-Z]{2}$/.test(country) && !provider) return undefined;
    return {
      country: /^[A-Z]{2}$/.test(country) ? country : undefined,
      provider: provider || undefined,
    };
  };
}

/** For example "Deutschland, Deutsche Telekom AG", or "eigene Adresse". */
export function originText({ country, provider, own }: Origin, language: Language): string {
  if (own) return texts[language].ownAddress;
  const name = country && new Intl.DisplayNames(language, { type: 'region' }).of(country);
  return [name, provider].filter(Boolean).join(', ');
}

/** The same, and whether the address is known for attacks. */
export const fullOriginText = (origin: Origin, language: Language): string =>
  [originText(origin, language), origin.listed && texts[language].listed]
    .filter(Boolean)
    .join(', ');
