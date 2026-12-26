// Log text comes from anyone who can reach a logged service. These functions make it
// harmless to show; what it says stays untrusted.

/** One line without control, invisible and direction-changing characters, cut to a length. */
export function clean(text: string, length = 200): string {
  const line = text
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ')
    .replace(/[\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu, '')
    .trim();
  const characters = [...line];
  return characters.length > length ? `${characters.slice(0, length - 1).join('')}…` : line;
}
