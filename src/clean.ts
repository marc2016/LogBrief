// Log text comes from anyone who can reach a logged service. These functions make it
// harmless to show; what it says stays untrusted.

/**
 * Makes sure that no program turns an address in a text into a link. What has no scheme and no
 * www in front stays, since it may just as well be the name of an own service.
 */
export const withoutLinks = (text: string) =>
  text
    .replace(/([a-z][a-z0-9+.-]*):\/\//gi, (link: string, scheme: string) =>
      /^hxxps?$/i.test(scheme)
        ? link
        : /^(?:https?|ftps?)$/i.test(scheme)
          ? `hxxp${/s$/i.test(scheme) ? 's' : ''}://`
          : `${scheme}[:]//`,
    )
    .replace(/\bwww\./gi, (www) => `${www.slice(0, -1)}[.]`);

/** One line without control, invisible and direction-changing characters, cut to a length. */
export function clean(text: string, length = 200): string {
  const line = text
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ')
    .replace(/[\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu, '')
    .trim();
  const characters = [...line];
  return characters.length > length ? `${characters.slice(0, length - 1).join('')}…` : line;
}
