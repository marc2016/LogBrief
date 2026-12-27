// The fixed texts of the report in all its languages.
import type { Config } from './config.ts';
import type { SectionName } from './settings.ts';

export type Language = Config['claude']['language'];
/** unrated: there are numbers, but Claude is switched off. */
export type Status = 'ok' | 'unrated' | 'attention' | 'critical' | 'failed';
export type Severity = 'info' | 'warning' | 'critical';

function inUnit(seconds: number): [count: number, unit: 'minute' | 'hour' | 'day'] {
  if (seconds % 86_400 === 0) return [seconds / 86_400, 'day'];
  if (seconds % 3_600 === 0) return [seconds / 3_600, 'hour'];
  return [seconds / 60, 'minute'];
}

const en = {
  status: {
    ok: 'All fine',
    unrated: 'Not rated',
    attention: 'Please have a look',
    critical: 'Act now',
    failed: 'No report possible',
  } satisfies Record<Status, string> as Record<Status, string>,
  severity: { info: 'Note', warning: 'Warning', critical: 'Critical' } as Record<Severity, string>,
  isNew: 'New',
  manyWithin: (minutes: number) =>
    minutes % 60 === 0
      ? `Many within ${minutes === 60 ? 'an hour' : `${minutes / 60} hours`}`
      : `Many within ${minutes === 1 ? 'a minute' : `${minutes} minutes`}`,
  newMark: 'new',
  firstRun: 'First run, these exist already',
  testTitle: 'Test message',
  testHeadline: 'Delivery works',
  testNote: 'Reports from LogBrief arrive here.',
  problems: 'Problems of this run',
  todo: 'What to do',
  nothingTodo: 'Nothing to do.',
  numbers: 'Numbers',
  previously: (total: string) => `before: ${total}`,
  leftOut: (count: string) => `${count} known left out`,
  more: (count: string) => `and ${count} more`,
  newHeadline: (count: number) =>
    count === 1 ? 'Something new has turned up' : `${count} new things have turned up`,
  burstHeadline: (count: number) =>
    count === 1 ? 'Something is piling up' : `${count} things are piling up`,
  unratedHeadline: 'The numbers are here, the rating by Claude is missing',
  numbersOnly: 'The numbers of the last run',
  claudeFailed: (reason: string) => `Claude could not rate the summary: ${reason}`,
  queryFailed: (title: string, reason: string) => `"${title}" could not be queried: ${reason}`,
  incomplete: (title: string) =>
    `"${title}" has too many different values, so new ones may be missing. ` +
    'Raise source.max_series and max_query_series in Loki.',
  noFields: (title: string) =>
    `"${title}": no line has the fields asked for. Does the expression under parse fit?`,
  stateLost: 'The last run could not be read, so nothing can be marked as new this time.',
  notSaved: (reason: string) => `The report could not be saved: ${reason}`,
  emptyHeadline: 'No logs arrive',
  noQueries:
    'There is nothing to count yet. LogBrief found no logs that one of its templates is for, and ' +
    'the settings have no queries of your own.',
  empty: 'Loki answers, but has no lines for the period. Is the sender of the logs still running?',
  failedHeadline: 'The logs could not be read',
  silentSince: (time: string) => `No logs have arrived since about ${time}.`,
  checkSender: 'Loki answers. Is the sender of the logs still running?',
  unreadableSince: (time: string) => `This has been so since about ${time}.`,
  backHeadline: 'Logs arrive again',
  back: (time: string) => `They had been missing since about ${time}.`,
  ownAddress: 'own address',
  ratedLater: 'The next daily report has the rating.',
  cut: '… shortened, the full report is saved.',
  listed: 'on a blocklist',
  gotThrough: 'Got through from a blocklist',
  gotThroughNote:
    'Often these are only scanners that look at a start page. Look closer at services that nobody else uses from outside.',
  noBlocklist: 'Known attackers are not marked',
  blocklistFailed: (reason: string) =>
    `The list for that could not be downloaded from GitHub: ${reason}. ` +
    'LogBrief tries again every 15 minutes.',
  noOrigins: 'Country and provider are missing',
  originsFailed: (reason: string) =>
    `The lists for them could not be downloaded from GitHub: ${reason}. ` +
    'LogBrief tries again every 15 minutes.',
  web: {
    current: 'Current',
    reports: 'Reports',
    logs: 'Logs',
    newSince: 'New since the last report',
    noReport: 'There is no report yet.',
    nextRun: (time: string) => `Next report: ${time}`,
    make: 'Make a report now',
    making: 'A report is being made. It appears here when it is ready.',
    outdated: 'This page was out of date. Please open the start page again and retry.',
    reportOf: (time: string) => `Report of ${time}`,
    count: 'Lines',
    showLines: 'Show lines',
    overTime: 'Over time',
    linesPer: (seconds: number) => {
      const [count, unit] = inUnit(seconds);
      return count === 1 ? `Lines per ${unit}` : `Lines per ${count} ${unit}s`;
    },
    earlier: 'Compared with earlier reports',
    asTable: 'Show as a table',
    period: 'Period',
    hours: (count: number) => (count === 1 ? '1 hour' : `${count} hours`),
    days: (count: number) => `${count} days`,
    query: 'Query',
    contains: 'Contains',
    show: 'Show',
    time: 'Time',
    line: 'Line',
    noLines: 'No lines in this period.',
    newest: (count: string) => `The newest ${count} lines`,
    found: (count: string) => `${count} lines`,
    notFound: 'This page does not exist.',
  },
  known: {
    mark: 'known',
    title: 'Mark as known',
    description:
      'From the next report on, such lines are neither counted nor reported, and Claude does not ' +
      'hear of them. You can undo this in the settings.',
    fields: 'Leave out lines in which all of this applies',
    scope: 'Where',
    everywhere: 'In all queries with these fields',
    onlyIn: (query: string) => `Only in ${query}`,
    label: 'Name (optional)',
    cancel: 'Cancel',
    chooseOne: 'Choose at least one value.',
    gone: 'There is nothing here that can be marked.',
    remove: 'Remove',
    changed: 'The list has changed in the meantime. This is how it is now.',
  },
  map: {
    name: 'Map',
    title: 'Who connects from where to which service?',
    views: { globe: 'Globe', flow: 'Flow', net: 'Net' },
    hints: {
      globe:
        'Drag to turn the globe, tap a country to pick it. The dots fly from where they come to your home. Those from the home network circle around it.',
      flow: 'Origins on the left, services on the right. What the firewall blocks ends in the middle. Small numbers are drawn wider than they are, so that they can be seen.',
      net: 'Each circle is an address and can be moved. Whoever tries many services stands out by many red lines. The most frequent addresses are shown, those on a blocklist with an exclamation mark.',
    },
    kinds: { reached: 'Reached', refused: 'Refused', blocked: 'Blocked' },
    kindsLong: {
      reached: 'answered by the service',
      refused: 'refused by the service',
      blocked: 'blocked by the firewall',
    },
    kindsLabel: 'Show or hide kinds',
    view: 'View',
    graph: 'Connections to the services; the table below has the same numbers',
    closer: 'Closer',
    farther: 'Farther away',
    play: 'Play the day',
    pause: 'Pause',
    hour: 'Time of day, the whole day at the very left',
    all: 'All connections',
    wholeDay: '24 hours',
    clear: 'Clear selection',
    from: 'From',
    service: 'Service',
    everything: (count: string) => `Show all ${count}`,
    fewer: 'Show fewer',
    firstOnly: (count: string) => `The ${count} most frequent ones are shown.`,
    nothing: 'There was nothing here at this time.',
    lan: 'Home network',
    unknown: 'Unknown origin',
    others: 'Others',
    otherAddresses: 'Other addresses',
    tooMany: 'Too many to look up each one',
    firewall: 'Firewall',
    home: 'Your home',
    loading: 'Reading the logs …',
    failed: 'The connections could not be loaded. Please reload the page.',
    needsScript: 'This page needs JavaScript. All others work without it.',
    noOrigins: 'Countries are not known yet, so the globe stays empty.',
    noQueries:
      'No query says anything about connections yet. The queries of the examples for Nginx ' +
      'Proxy Manager and IPFire work by themselves; for others, add connections to the query, ' +
      'for example: connections: { from: client, to: host, kind: reached }',
  },
  settings: {
    title: 'Settings',
    back: 'All settings',
    save: 'Save',
    saved: 'Saved and applied',
    saveAndTest: 'Save and send a test',
    tested: (channel: string) => `Saved, and the test message was sent by ${channel}`,
    testedNote: 'It should arrive in a moment.',
    testFailed: (channel: string) => `Saved, but the test message by ${channel} failed`,
    stillMissing: (names: string) => `Still missing: ${names}`,
    notSaved: 'Not saved yet',
    lookAgain: 'Please look at the marked places.',
    typeAgain: 'Please enter credentials again, they are not shown here.',
    wrong: 'This does not fit yet.',
    missing: 'This is still missing.',
    set: 'Set. Leave it empty to keep it.',
    notSet: 'Not set.',
    remove: 'Remove',
    reset: 'Back to the files',
    resetNote: 'This page then has the values of config.yaml and .env again.',
    changed: 'changed here',
    on: 'on',
    off: 'off',
    nowhere: 'only in the web interface',
    entries: (count: number) => (count === 1 ? '1 entry' : `${count} entries`),
    assigned: (count: number) =>
      count > 0 ? `${count} set by hand` : 'recognised by their domain',
    service: 'Service',
    ownLogo: 'Own logo',
    logoAddress: 'Address of the logo',
    logoFailed: (url: string, reason: string) =>
      `The logo at ${url} could not be loaded: ${reason}`,
    noPicture: 'there is no picture. It has to be the address of the file, not of a page',
    tooBig: 'it is bigger than 1 MB',
    waiting: 'Credentials are missing, so there are no reports yet',
    open: 'Open the settings',
    noPassword: 'The settings need a password',
    noPasswordNote:
      'Credentials are entered here, so the web interface has to be protected first. Set ' +
      'WEB_PASSWORD in the .env of LogBrief and create the container again:',
    adopt: 'Take over credentials from .env',
    adoptNote:
      'These still come from .env. After taking them over, LogBrief no longer needs them there:',
    adoptButton: 'Take over',
    allHere: 'No credentials come from .env any more.',
    note:
      'The port, the data directory and delivery to files stay in config.yaml. Without HTTPS, what ' +
      'you enter crosses your network unencrypted.',
    listed: 'Only these networks',
    templates: {
      detect: 'Set up queries by itself',
      note:
        'LogBrief brings queries for these services. Once Loki has their logs, they are used, and ' +
        'updates keep them current.',
      title: 'Where the query is used',
      on: 'Report and Claude',
      report: 'Report only',
      off: 'Off',
      own: 'your own version',
      missing: 'no logs',
      hints: 'What Claude is told about it',
      notFound: (names: string) => `No logs in the last seven days: ${names}`,
      copies: (names: string) =>
        `Your own queries below still have these, unchanged: ${names}. They count only once, and you can delete them there.`,
      owns: (names: string) =>
        `You changed these below, so they stay as they are: ${names}. Delete them there to use the template.`,
      search: 'Save and look for logs now',
      found: (names: string) => `Found and set up: ${names}`,
      nothing: 'Saved. No further logs were found',
      failed: 'Saved, but Loki could not be asked',
    },
    sections: {
      delivery: ['Delivery', 'Where the reports are sent. Without any way, they are only here.'],
      claude: ['Claude', 'The rating, its language and the access.'],
      schedule: ['Report', 'When it comes, what it covers and how long it is kept.'],
      watch: ['Monitoring', 'Checks between the daily reports.'],
      known: ['Known devices', 'Devices and addresses that are not reported.'],
      services: ['Services', 'Which service is behind a domain, shown with its name and logo.'],
      privacy: ['Addresses', 'What Claude gets to see of them, and what is shown next to them.'],
      queries: ['Queries', 'What is counted in the logs.'],
      source: ['Loki', 'Where the logs come from.'],
      access: ['Password', 'The password of this web interface.'],
    } as Record<SectionName, [title: string, description: string]>,
    channels: { pushover: 'Pushover', ntfy: 'ntfy', email: 'Email', webhook: 'Webhook' } as Record<
      string,
      string
    >,
    /** The name of each setting and credential, and how it has to look. */
    fields: {
      'delivery.ntfy.server': ['Server'],
      'delivery.email.host': ['Mail server', 'Such as smtp.example.org'],
      'delivery.email.port': ['Port'],
      'delivery.email.security': ['Encryption'],
      'delivery.email.from': ['Sender', 'An email address'],
      'delivery.email.to': ['Recipients', 'One address in each line'],
      'claude.enabled': ['Have Claude rate the numbers'],
      'claude.model': ['Model', 'Such as sonnet, opus or haiku'],
      'claude.language': ['Language', 'For the reports and this web interface'],
      'claude.hints': ['Hints for Claude', 'What is normal in your network'],
      'claude.timeout_seconds': ['Longest wait for Claude, in seconds'],
      'schedule.time': ['Time'],
      'schedule.period': ['Period', 'Hours or days, such as 24h or 7d'],
      'schedule.timezone': ['Time zone', 'Such as Europe/Berlin'],
      'compare.remember_days': [
        'Days that something counts as seen',
        '0: new is what the last report did not have',
      ],
      'storage.keep_days': ['Days that reports are kept'],
      'watch.alerts': ['Send new openings, many failed logins and the like at once'],
      'watch.every': ['Check every', 'Minutes or hours, such as 5m or 1h'],
      'watch.silence': [
        'Message if no logs arrive for',
        'Such as 1h, at least twice the interval above. Needs the heartbeat under Loki. Empty: no message',
      ],
      known: ['Known devices', 'As under known in config.yaml'],
      services: [
        'Domain, or address with port',
        'Leave a service empty and LogBrief recognises it by its domain. Any name is possible, ' +
          'a known one also brings its logo. A - shows no service. ' +
          'LogBrief downloads an own logo once and renews it when you save.',
      ],
      'privacy.replace': ['Hide from Claude'],
      'privacy.keep': ['Never hide', 'One address or network in each line'],
      'origin.enabled': ['Show country and provider next to public addresses'],
      'origin.claude': ['Tell Claude country and provider, without the address'],
      'blocklist.enabled': [
        'Mark addresses of known attackers',
        'From a public list that is searched locally',
      ],
      'own.detect': ['Find and mark the own public address', 'Asks api.ipify.org once an hour'],
      'own.addresses': [
        'More own addresses',
        'One address or network in each line, such as the own IPv6 network',
      ],
      templates: ['Templates'],
      queries: [
        'Your own queries',
        'Only for logs without a template. As under queries in config.yaml',
      ],
      field_names: ['Names of the fields in the report', 'One in each line, such as src: Source'],
      'source.url': ['Address', 'Such as http://loki:3100'],
      'source.heartbeat': ['Heartbeat', 'A LogQL query whose lines must always exist'],
      'source.tenant': ['Tenant', 'Only if Loki has several'],
      'source.timeout_seconds': ['Longest wait for Loki, in seconds'],
      'source.max_series': ['Most values per count', 'Not more than max_query_series in Loki'],
      PUSHOVER_TOKEN: [
        'Token of the application',
        '30 letters and digits from pushover.net/apps/build',
      ],
      PUSHOVER_USER: ['User key', '30 letters and digits from pushover.net'],
      NTFY_TOPIC: ['Topic', 'Letters, digits, - and _. Hard to guess, or others can read along'],
      NTFY_TOKEN: ['Token', 'Only if the server asks for it'],
      SMTP_USERNAME: ['User name', 'Together with the password, if the server asks for it'],
      SMTP_PASSWORD: ['Password'],
      WEBHOOK_URL: ['Address', 'Beginning with https:// or http://'],
      WEBHOOK_TOKEN: ['Token', 'Sent as Authorization: Bearer'],
      CLAUDE_CODE_OAUTH_TOKEN: ['Token of the subscription', 'From claude setup-token'],
      ANTHROPIC_API_KEY: ['Or an API key', 'A new one replaces the token, and the other way round'],
      LOKI_USERNAME: ['User name', 'Only if Loki asks for it, together with the password'],
      LOKI_PASSWORD: ['Password'],
      LOKI_TOKEN: ['Or a token', 'Instead of user name and password'],
      WEB_PASSWORD: ['New password', 'The browser asks for it right after saving'],
    } as Record<string, [label: string, hint?: string]>,
    options: {
      starttls: 'STARTTLS',
      tls: 'TLS',
      none: 'None',
      de: 'Deutsch',
      en: 'English',
      all: 'All addresses',
      public: 'Public addresses',
      private: 'Private addresses',
      list: 'Only certain networks',
    } as Record<string, string>,
  },
};

export type Texts = typeof en;

const de: Texts = {
  status: {
    ok: 'Alles in Ordnung',
    unrated: 'Ohne Bewertung',
    attention: 'Bitte ansehen',
    critical: 'Jetzt handeln',
    failed: 'Kein Bericht möglich',
  },
  severity: { info: 'Hinweis', warning: 'Warnung', critical: 'Kritisch' },
  isNew: 'Neu',
  manyWithin: (minutes) =>
    minutes % 60 === 0
      ? `Viele innerhalb ${minutes === 60 ? 'einer Stunde' : `von ${minutes / 60} Stunden`}`
      : `Viele innerhalb ${minutes === 1 ? 'einer Minute' : `von ${minutes} Minuten`}`,
  newMark: 'neu',
  firstRun: 'Erster Lauf, das gibt es bereits',
  testTitle: 'Testnachricht',
  testHeadline: 'Der Versand funktioniert',
  testNote: 'Hier kommen die Berichte von LogBrief an.',
  problems: 'Probleme bei diesem Lauf',
  todo: 'Was zu tun ist',
  nothingTodo: 'Nichts zu tun.',
  numbers: 'Zahlen',
  previously: (total) => `vorher: ${total}`,
  leftOut: (count) => `${count} bekannte ausgelassen`,
  more: (count) => `und ${count} weitere`,
  newHeadline: (count) =>
    count === 1 ? 'Etwas Neues ist aufgetaucht' : `${count} neue Dinge sind aufgetaucht`,
  burstHeadline: (count) => (count === 1 ? 'Etwas häuft sich' : `${count} Dinge häufen sich`),
  unratedHeadline: 'Die Zahlen sind da, die Bewertung durch Claude fehlt',
  numbersOnly: 'Die Zahlen des letzten Laufs',
  claudeFailed: (reason) => `Claude konnte die Zusammenfassung nicht bewerten: ${reason}`,
  queryFailed: (title, reason) => `„${title}“ konnte nicht abgefragt werden: ${reason}`,
  incomplete: (title) =>
    `„${title}“ hat zu viele verschiedene Werte, neue können deshalb fehlen. ` +
    'Erhöhe source.max_series und max_query_series in Loki.',
  noFields: (title) =>
    `„${title}“: Keine Zeile hat die gesuchten Felder. Passt der Ausdruck unter parse?`,
  stateLost:
    'Der letzte Lauf war nicht lesbar, deshalb kann diesmal nichts als neu markiert werden.',
  notSaved: (reason) => `Der Bericht konnte nicht gespeichert werden: ${reason}`,
  emptyHeadline: 'Es kommen keine Logs an',
  noQueries:
    'Es gibt noch nichts zu zählen. LogBrief hat keine Logs gefunden, zu denen eine seiner ' +
    'Vorlagen passt, und in den Einstellungen stehen keine eigenen Abfragen.',
  empty:
    'Loki antwortet, hat für den Zeitraum aber keine Zeilen. Läuft der Absender der Logs noch?',
  failedHeadline: 'Die Logs konnten nicht gelesen werden',
  silentSince: (time) => `Seit etwa ${time} kommen keine Logs mehr an.`,
  checkSender: 'Loki antwortet. Läuft der Absender der Logs noch?',
  unreadableSince: (time) => `Das ist seit etwa ${time} so.`,
  backHeadline: 'Es kommen wieder Logs an',
  back: (time) => `Sie haben seit etwa ${time} gefehlt.`,
  ownAddress: 'eigene Adresse',
  ratedLater: 'Die Bewertung kommt mit dem nächsten Tagesbericht.',
  cut: '… gekürzt, der ganze Bericht ist gespeichert.',
  listed: 'auf Angreiferliste',
  gotThrough: 'Durchgekommen trotz Angreiferliste',
  gotThroughNote:
    'Oft sind das nur Scanner, die sich eine Startseite ansehen. Genauer hinsehen lohnt sich bei Diensten, die sonst niemand von außen nutzt.',
  noBlocklist: 'Bekannte Angreifer werden nicht markiert',
  blocklistFailed: (reason) =>
    `Die Liste dafür konnte nicht von GitHub geladen werden: ${reason}. ` +
    'LogBrief versucht es alle 15 Minuten wieder.',
  noOrigins: 'Land und Anbieter fehlen',
  originsFailed: (reason) =>
    `Die Listen dafür konnten nicht von GitHub geladen werden: ${reason}. ` +
    'LogBrief versucht es alle 15 Minuten wieder.',
  web: {
    current: 'Aktuell',
    reports: 'Berichte',
    logs: 'Logs',
    newSince: 'Neu seit dem letzten Bericht',
    noReport: 'Es gibt noch keinen Bericht.',
    nextRun: (time) => `Nächster Bericht: ${time}`,
    make: 'Jetzt Bericht erstellen',
    making: 'Ein Bericht wird erstellt. Er erscheint hier, sobald er fertig ist.',
    outdated: 'Die Seite war veraltet. Bitte öffne die Startseite neu und versuche es noch einmal.',
    reportOf: (time) => `Bericht vom ${time}`,
    count: 'Zeilen',
    showLines: 'Zeilen ansehen',
    overTime: 'Im Verlauf',
    linesPer: (seconds) => {
      const [count, unit] = inUnit(seconds);
      const [one, several] = {
        minute: ['Minute', 'Minuten'],
        hour: ['Stunde', 'Stunden'],
        day: ['Tag', 'Tage'],
      }[unit];
      return count === 1 ? `Zeilen je ${one}` : `Zeilen je ${count} ${several}`;
    },
    earlier: 'Im Vergleich mit früheren Berichten',
    asTable: 'Als Tabelle ansehen',
    period: 'Zeitraum',
    hours: (count) => (count === 1 ? '1 Stunde' : `${count} Stunden`),
    days: (count) => `${count} Tage`,
    query: 'Abfrage',
    contains: 'Enthält',
    show: 'Anzeigen',
    time: 'Zeit',
    line: 'Zeile',
    noLines: 'Keine Zeilen in diesem Zeitraum.',
    newest: (count) => `Die neuesten ${count} Zeilen`,
    found: (count) => `${count} Zeilen`,
    notFound: 'Diese Seite gibt es nicht.',
  },
  known: {
    mark: 'bekannt',
    title: 'Als bekannt markieren',
    description:
      'Solche Zeilen werden ab dem nächsten Bericht nicht mehr gezählt und nicht mehr gemeldet, ' +
      'und auch Claude erfährt nichts davon. In den Einstellungen lässt sich das rückgängig machen.',
    fields: 'Zeilen auslassen, bei denen all das zutrifft',
    scope: 'Wo',
    everywhere: 'In allen Abfragen mit diesen Feldern',
    onlyIn: (query) => `Nur in ${query}`,
    label: 'Name (freiwillig)',
    cancel: 'Abbrechen',
    chooseOne: 'Wähle mindestens einen Wert aus.',
    gone: 'Hier ist nichts, das sich markieren lässt.',
    remove: 'Entfernen',
    changed: 'Die Liste hat sich inzwischen geändert. So sieht sie jetzt aus.',
  },
  map: {
    name: 'Karte',
    title: 'Wer verbindet sich von wo mit welchem Dienst?',
    views: { globe: 'Globus', flow: 'Fluss', net: 'Netz' },
    hints: {
      globe:
        'Ziehen dreht die Kugel, ein Tipp auf ein Land wählt es aus. Die Punkte fliegen vom Herkunftsland zu dir nach Hause. Was aus dem Heimnetz kommt, kreist darum.',
      flow: 'Links die Herkunft, rechts die Dienste. Was die Firewall blockt, endet in der Mitte. Kleine Mengen sind breiter gezeichnet, als sie sind, damit man sie sieht.',
      net: 'Jeder Kreis ist eine Adresse und lässt sich verschieben. Wer viele Dienste durchprobiert, fällt durch viele rote Linien auf. Zu sehen sind die häufigsten Adressen, die von der Angreiferliste mit Ausrufezeichen.',
    },
    kinds: { reached: 'Zugriff', refused: 'Abgewiesen', blocked: 'Geblockt' },
    kindsLong: {
      reached: 'vom Dienst beantwortet',
      refused: 'vom Dienst abgewiesen',
      blocked: 'an der Firewall geblockt',
    },
    kindsLabel: 'Arten ein- und ausblenden',
    view: 'Ansicht',
    graph: 'Verbindungen zu den Diensten; dieselben Zahlen stehen in der Tabelle darunter',
    closer: 'Vergrößern',
    farther: 'Verkleinern',
    play: 'Tag abspielen',
    pause: 'Anhalten',
    hour: 'Uhrzeit, ganz links der ganze Tag',
    all: 'Alle Verbindungen',
    wholeDay: '24 Std.',
    clear: 'Auswahl aufheben',
    from: 'Von',
    service: 'Dienst',
    everything: (count) => `Alle ${count} zeigen`,
    fewer: 'Weniger zeigen',
    firstOnly: (count) => `Zu sehen sind die ${count} häufigsten.`,
    nothing: 'In dieser Zeit gab es hier nichts.',
    lan: 'Heimnetz',
    unknown: 'Unbekannte Herkunft',
    others: 'Weitere',
    otherAddresses: 'Weitere Adressen',
    tooMany: 'Zu viele, um jede nachzuschlagen',
    firewall: 'Firewall',
    home: 'Dein Zuhause',
    loading: 'Die Logs werden gelesen …',
    failed: 'Die Verbindungen konnten nicht geladen werden. Bitte lade die Seite neu.',
    needsScript: 'Diese Seite braucht JavaScript. Alle anderen kommen ohne aus.',
    noOrigins: 'Die Länder sind noch nicht bekannt, deshalb bleibt der Globus leer.',
    noQueries:
      'Noch keine Abfrage sagt etwas über Verbindungen aus. Die Abfragen der Beispiele für den ' +
      'Nginx Proxy Manager und IPFire funktionieren von selbst; bei anderen ergänze ' +
      'connections in der Abfrage, zum Beispiel: ' +
      'connections: { from: client, to: host, kind: reached }',
  },
  settings: {
    title: 'Einstellungen',
    back: 'Alle Einstellungen',
    save: 'Speichern',
    saved: 'Gespeichert und übernommen',
    saveAndTest: 'Speichern und testen',
    tested: (channel) => `Gespeichert und Testnachricht per ${channel} verschickt`,
    testedNote: 'Sie sollte gleich ankommen.',
    testFailed: (channel) => `Gespeichert, aber die Testnachricht per ${channel} ging nicht raus`,
    stillMissing: (names) => `Es fehlt noch: ${names}`,
    notSaved: 'Noch nicht gespeichert',
    lookAgain: 'Bitte sieh dir die markierten Stellen an.',
    typeAgain: 'Zugangsdaten bitte noch einmal eingeben, sie werden hier nicht angezeigt.',
    wrong: 'Das passt noch nicht.',
    missing: 'Das fehlt noch.',
    set: 'Gesetzt. Leer lassen, um es zu behalten.',
    notSet: 'Nicht gesetzt.',
    remove: 'Entfernen',
    reset: 'Zurück zu den Dateien',
    resetNote: 'Auf dieser Seite gelten dann wieder die Werte aus config.yaml und .env.',
    changed: 'hier geändert',
    on: 'an',
    off: 'aus',
    nowhere: 'nur in der Web-Oberfläche',
    entries: (count) => (count === 1 ? '1 Eintrag' : `${count} Einträge`),
    assigned: (count) => (count > 0 ? `${count} selbst zugeordnet` : 'an der Domain erkannt'),
    service: 'Dienst',
    ownLogo: 'Eigenes Logo',
    logoAddress: 'Adresse des Logos',
    logoFailed: (url, reason) => `Das Logo unter ${url} konnte nicht geladen werden: ${reason}`,
    noPicture: 'Dort ist kein Bild. Nötig ist die Adresse der Datei, nicht die einer Seite',
    tooBig: 'Es ist größer als 1 MB',
    waiting: 'Es fehlen Zugangsdaten, deshalb gibt es noch keine Berichte',
    open: 'Einstellungen öffnen',
    noPassword: 'Die Einstellungen brauchen ein Passwort',
    noPasswordNote:
      'Hier werden Zugangsdaten eingegeben, deshalb muss die Web-Oberfläche zuerst geschützt sein. ' +
      'Setze WEB_PASSWORD in der .env von LogBrief und erstelle den Container neu:',
    adopt: 'Zugangsdaten aus der .env übernehmen',
    adoptNote:
      'Diese kommen noch aus der .env. Nach dem Übernehmen braucht LogBrief sie dort nicht mehr:',
    adoptButton: 'Übernehmen',
    allHere: 'Aus der .env kommen keine Zugangsdaten mehr.',
    note:
      'Port, Datenverzeichnis und Ablage als Datei bleiben in der config.yaml. Ohne HTTPS gehen ' +
      'deine Eingaben unverschlüsselt durchs Netz.',
    listed: 'Nur diese Netze',
    templates: {
      detect: 'Abfragen automatisch einrichten',
      note:
        'LogBrief bringt Abfragen für diese Dienste mit. Sobald ihre Logs in Loki sind, werden sie ' +
        'benutzt, und Updates halten sie aktuell.',
      title: 'Wo die Abfrage erscheint',
      on: 'Bericht und Claude',
      report: 'Nur Bericht',
      off: 'Aus',
      own: 'eigene Fassung',
      missing: 'keine Logs',
      hints: 'Was Claude dazu erfährt',
      notFound: (names) => `Keine Logs in den letzten sieben Tagen: ${names}`,
      copies: (names) =>
        `Unverändert auch noch unten bei deinen eigenen Abfragen: ${names}. Sie zählen nur einmal, du kannst sie dort löschen.`,
      owns: (names) =>
        `Unten von dir geändert und deshalb unangetastet: ${names}. Lösche sie dort, um die Vorlage zu benutzen.`,
      search: 'Speichern und jetzt suchen',
      found: (names) => `Gefunden und eingerichtet: ${names}`,
      nothing: 'Gespeichert. Es wurden keine weiteren Logs gefunden',
      failed: 'Gespeichert, aber Loki war nicht erreichbar',
    },
    sections: {
      delivery: ['Versand', 'Wohin die Berichte gehen. Ohne Versandweg stehen sie nur hier.'],
      claude: ['Claude', 'Die Bewertung, ihre Sprache und der Zugang.'],
      schedule: ['Bericht', 'Wann er kommt, was er umfasst und wie lange er bleibt.'],
      watch: ['Überwachung', 'Prüfungen zwischen den täglichen Berichten.'],
      known: ['Bekannte Geräte', 'Geräte und Adressen, die nicht gemeldet werden.'],
      services: ['Dienste', 'Welcher Dienst hinter einer Domain steckt, mit Name und Logo.'],
      privacy: ['Adressen', 'Was Claude davon zu sehen bekommt und was daneben steht.'],
      queries: ['Abfragen', 'Was in den Logs gezählt wird.'],
      source: ['Loki', 'Woher die Logs kommen.'],
      access: ['Passwort', 'Das Passwort dieser Web-Oberfläche.'],
    },
    channels: { pushover: 'Pushover', ntfy: 'ntfy', email: 'E-Mail', webhook: 'Webhook' },
    fields: {
      'delivery.ntfy.server': ['Server'],
      'delivery.email.host': ['Mailserver', 'Zum Beispiel smtp.example.org'],
      'delivery.email.port': ['Port'],
      'delivery.email.security': ['Verschlüsselung'],
      'delivery.email.from': ['Absender', 'Eine E-Mail-Adresse'],
      'delivery.email.to': ['Empfänger', 'Eine Adresse je Zeile'],
      'claude.enabled': ['Claude bewertet die Zahlen'],
      'claude.model': ['Modell', 'Zum Beispiel sonnet, opus oder haiku'],
      'claude.language': ['Sprache', 'Für die Berichte und diese Web-Oberfläche'],
      'claude.hints': ['Hinweise für Claude', 'Was in deinem Netz normal ist'],
      'claude.timeout_seconds': ['Höchstens auf Claude warten, in Sekunden'],
      'schedule.time': ['Uhrzeit'],
      'schedule.period': ['Zeitraum', 'Stunden oder Tage, zum Beispiel 24h oder 7d'],
      'schedule.timezone': ['Zeitzone', 'Zum Beispiel Europe/Berlin'],
      'compare.remember_days': [
        'Tage, die etwas als gesehen gilt',
        '0: Neu ist, was der letzte Bericht nicht hatte',
      ],
      'storage.keep_days': ['Tage, die Berichte bleiben'],
      'watch.alerts': ['Neue Freigaben, viele Fehlanmeldungen und Ähnliches sofort melden'],
      'watch.every': ['Prüfen alle', 'Minuten oder Stunden, zum Beispiel 5m oder 1h'],
      'watch.silence': [
        'Melden, wenn keine Logs kommen seit',
        'Zum Beispiel 1h, mindestens doppelt so lang wie der Abstand oben. Braucht das Lebenszeichen unter Loki. Leer: keine Meldung',
      ],
      known: ['Bekannte Geräte', 'Wie unter known in der config.yaml'],
      services: [
        'Domain oder Adresse mit Port',
        'Bleibt ein Dienst leer, erkennt LogBrief ihn an der Domain. Jeder Name ist möglich, ein ' +
          'bekannter bringt sein Logo mit. Ein - zeigt keinen Dienst. ' +
          'Ein eigenes Logo lädt LogBrief einmal herunter und erneuert es beim Speichern.',
      ],
      'privacy.replace': ['Vor Claude verbergen'],
      'privacy.keep': ['Nie verbergen', 'Eine Adresse oder ein Netz je Zeile'],
      'origin.enabled': ['Land und Anbieter neben öffentlichen Adressen zeigen'],
      'origin.claude': ['Claude Land und Anbieter nennen, ohne die Adresse'],
      'blocklist.enabled': [
        'Adressen bekannter Angreifer kennzeichnen',
        'Aus einer öffentlichen Liste, die LogBrief selbst durchsucht',
      ],
      'own.detect': [
        'Eigene öffentliche Adresse herausfinden und kennzeichnen',
        'Fragt einmal je Stunde api.ipify.org',
      ],
      'own.addresses': [
        'Weitere eigene Adressen',
        'Eine Adresse oder ein Netz je Zeile, zum Beispiel das eigene IPv6-Netz',
      ],
      templates: ['Vorlagen'],
      queries: [
        'Eigene Abfragen',
        'Nur nötig für Logs ohne Vorlage. Wie unter queries in der config.yaml',
      ],
      field_names: ['Namen der Felder im Bericht', 'Einer je Zeile, zum Beispiel src: Quelle'],
      'source.url': ['Adresse', 'Zum Beispiel http://loki:3100'],
      'source.heartbeat': ['Lebenszeichen', 'Eine LogQL-Abfrage, deren Zeilen es immer geben muss'],
      'source.tenant': ['Mandant', 'Nur wenn Loki mehrere hat'],
      'source.timeout_seconds': ['Höchstens auf Loki warten, in Sekunden'],
      'source.max_series': [
        'Höchstzahl der Werte je Zählung',
        'Nicht mehr als max_query_series in Loki',
      ],
      PUSHOVER_TOKEN: [
        'Token der Anwendung',
        '30 Buchstaben und Ziffern von pushover.net/apps/build',
      ],
      PUSHOVER_USER: ['Benutzerschlüssel', '30 Buchstaben und Ziffern von pushover.net'],
      NTFY_TOPIC: [
        'Topic',
        'Buchstaben, Ziffern, - und _. Schwer zu erraten, sonst können andere mitlesen',
      ],
      NTFY_TOKEN: ['Token', 'Nur wenn der Server ihn verlangt'],
      SMTP_USERNAME: ['Benutzername', 'Zusammen mit dem Passwort, wenn der Server es verlangt'],
      SMTP_PASSWORD: ['Passwort'],
      WEBHOOK_URL: ['Adresse', 'Beginnt mit https:// oder http://'],
      WEBHOOK_TOKEN: ['Token', 'Wird als Authorization: Bearer gesendet'],
      CLAUDE_CODE_OAUTH_TOKEN: ['Token des Abos', 'Aus claude setup-token'],
      ANTHROPIC_API_KEY: ['Oder ein API-Schlüssel', 'Ein neuer ersetzt den Token und umgekehrt'],
      LOKI_USERNAME: ['Benutzername', 'Nur wenn Loki es verlangt, zusammen mit dem Passwort'],
      LOKI_PASSWORD: ['Passwort'],
      LOKI_TOKEN: ['Oder ein Token', 'Statt Benutzername und Passwort'],
      WEB_PASSWORD: ['Neues Passwort', 'Der Browser fragt gleich nach dem Speichern danach'],
    },
    options: {
      starttls: 'STARTTLS',
      tls: 'TLS',
      none: 'Keine',
      de: 'Deutsch',
      en: 'English',
      all: 'Alle Adressen',
      public: 'Öffentliche Adressen',
      private: 'Private Adressen',
      list: 'Nur bestimmte Netze',
    },
  },
};

export const texts: Record<Language, Texts> = { en, de };
