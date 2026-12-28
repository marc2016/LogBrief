// Ready-made instructions for what stands out: where to look in IPFire, and what to change there.
// The texts are fixed, so that nobody is sent to a menu that does not exist; Claude can only choose
// one of them.
import type { Language } from './texts.ts';

export const guides = [
  'ipfire-forward',
  'ipfire-access',
  'ipfire-blocked-device',
  'ipfire-ips',
  'ipfire-ips-device',
  'ipfire-device',
] as const;
export type Guide = (typeof guides)[number];

export interface Steps {
  guide: Guide;
  /** What to look for, such as: 192.168.1.5, Port 443 (TCP). */
  target?: string | undefined;
}

/** What to look for, by the names that the fields have in the queries of the example. */
export function targetOf(values: Readonly<Record<string, string>>): string | undefined {
  const { device, src, dst, ip, mac, dpt, proto, signature } = values;
  const port = dpt ? `Port ${dpt}${proto ? ` (${proto})` : ''}` : proto;
  const parts = [device, src, dst, ip, mac, port, signature];
  return parts.filter(Boolean).join(', ') || undefined;
}

// The names of the menus are those of IPFire in each language.
const texts: Record<Language, Record<Guide, (target: string | undefined) => string[]>> = {
  en: {
    'ipfire-forward': (target) => [
      `Open Firewall → Firewall Rules and find the rule for ${target ?? 'this destination and port'}. The port on the outside may be another one there.`,
      'If you want this opening, there is nothing to do. Otherwise edit the rule, switch it off and apply the changes.',
      'If it should stay, but not for everybody, set the source of the rule to the addresses that need it.',
    ],
    'ipfire-access': (target) => [
      `Open Firewall → Firewall Rules and find the rule that opens ${target ?? 'this port'} on the firewall itself.`,
      'If you want this access, there is nothing to do. Otherwise edit the rule, switch it off and apply the changes.',
      'If it should stay, but not for everybody, set the source of the rule to the addresses that need it.',
    ],
    'ipfire-blocked-device': (target) => [
      `Open Logs → Firewall Logs and look for ${target ?? 'the device'}. The chain there says what blocked it.`,
      'If the device may do this, create a new rule under Firewall → Firewall Rules that accepts exactly this: the device as source, and only this destination and port.',
      'Otherwise leave it blocked, and check on the device which program tries it.',
    ],
    'ipfire-ips': (target) => [
      `Open Logs → IPS Logs and look for ${target ?? 'the alert'}. It shows which address was the target.`,
      'Under Firewall → Intrusion Prevention, check whether the provider of the rule is set to "Monitor traffic only". Then attacks are only logged and not stopped.',
      'If it is a false alarm, switch off only this one rule there with "Customize ruleset".',
    ],
    'ipfire-ips-device': (target) => [
      `Open Logs → IPS Logs and look for ${target ?? 'the device'}. It shows which address the device contacted.`,
      'If you cannot explain it, cut the device off until you have checked it: under Firewall → Firewall Rules, a new rule at the top with the device as source, RED as destination and the action DROP.',
      'If it is a false alarm, switch off only this one rule under Firewall → Intrusion Prevention with "Customize ruleset".',
    ],
    'ipfire-device': (target) => [
      `Open Network → DHCP Server and look for ${target ?? 'the device'} among the current leases.`,
      'If you know it, there is nothing to do. With a fixed lease there, it always gets the same address.',
      'If you do not know it, change the password of the Wi-Fi. In the blue network, also check under Firewall which devices have access.',
    ],
  },
  de: {
    'ipfire-forward': (target) => [
      `Öffne Firewall → Firewallregeln und suche die Regel zu ${target ?? 'diesem Ziel und Port'}. Der Port von außen kann dort ein anderer sein.`,
      'Ist die Freigabe gewollt, ist nichts zu tun. Sonst bearbeite die Regel, schalte sie aus und übernimm die Änderung.',
      'Soll sie bleiben, aber nicht für alle, trage als Quelle der Regel nur die Adressen ein, die sie brauchen.',
    ],
    'ipfire-access': (target) => [
      `Öffne Firewall → Firewallregeln und suche die Regel, die ${target ?? 'diesen Port'} auf der Firewall selbst öffnet.`,
      'Ist der Zugang gewollt, ist nichts zu tun. Sonst bearbeite die Regel, schalte sie aus und übernimm die Änderung.',
      'Soll er bleiben, aber nicht für alle, trage als Quelle der Regel nur die Adressen ein, die ihn brauchen.',
    ],
    'ipfire-blocked-device': (target) => [
      `Öffne Protokolldateien → Firewallprotokolldateien und suche ${target ?? 'das Gerät'}. Die Kette (Chain) zeigt dort, was geblockt hat.`,
      'Darf das Gerät das, lege unter Firewall → Firewallregeln eine neue Regel an, die genau das erlaubt: das Gerät als Quelle und nur dieses Ziel mit diesem Port.',
      'Sonst lass es geblockt und sieh auf dem Gerät nach, welches Programm das versucht.',
    ],
    'ipfire-ips': (target) => [
      `Öffne Protokolldateien → IPS-Protokolldateien und suche ${target ?? 'die Meldung'}. Dort steht, welche Adresse das Ziel war.`,
      'Prüfe unter Firewall → Einbruchsverhinderung, ob beim Anbieter der Regel „Netzwerkpakete nur überprüfen“ eingestellt ist. Dann werden Angriffe nur gemeldet und nicht gestoppt.',
      'Ist es ein Fehlalarm, schalte dort in der Liste der Regeln nur diese eine ab.',
    ],
    'ipfire-ips-device': (target) => [
      `Öffne Protokolldateien → IPS-Protokolldateien und suche ${target ?? 'das Gerät'}. Dort steht, welche Adresse das Gerät angesprochen hat.`,
      'Kannst du es dir nicht erklären, sperre das Gerät, bis du es geprüft hast: unter Firewall → Firewallregeln eine neue Regel ganz oben mit dem Gerät als Quelle, ROT als Ziel und der Aktion DROP.',
      'Ist es ein Fehlalarm, schalte unter Firewall → Einbruchsverhinderung in der Liste der Regeln nur diese eine ab.',
    ],
    'ipfire-device': (target) => [
      `Öffne Netzwerk → DHCP-Server und suche ${target ?? 'das Gerät'} bei den aktuellen Zuordnungen.`,
      'Kennst du es, ist nichts zu tun. Mit einer festen Zuordnung bekommt es dort immer dieselbe Adresse.',
      'Kennst du es nicht, ändere das Passwort des WLANs. Im blauen Netz prüfe auch unter Firewall, welche Geräte Zugriff haben.',
    ],
  },
};

const shownTargets = 3;

/** The instructions for all of these that share a guide, which is that of the first. */
export function stepTexts(language: Language, steps: readonly Steps[]): string[] {
  const [first] = steps;
  if (!first) return [];
  // A report may be from a version that knew other guides.
  if (!Object.hasOwn(texts[language], first.guide)) return [];
  const targets = [
    ...new Set(
      steps.flatMap(({ guide, target }) => (guide === first.guide && target ? [target] : [])),
    ),
  ];
  const more = targets.length - shownTargets;
  const rest = more > 0 ? (language === 'de' ? ` und ${more} weitere` : ` and ${more} more`) : '';
  const text = targets.length > 0 ? targets.slice(0, shownTargets).join('; ') + rest : undefined;
  return texts[language][first.guide](text);
}
