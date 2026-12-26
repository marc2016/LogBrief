// The fixed texts of the report in all its languages.
import type { Config } from './config.ts';

export type Language = Config['claude']['language'];
/** unrated: there are numbers, but Claude is switched off. */
export type Status = 'ok' | 'unrated' | 'attention' | 'critical' | 'failed';
export type Severity = 'info' | 'warning' | 'critical';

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
  newMark: 'new',
  firstRun: 'First run, these exist already',
  problems: 'Problems of this run',
  todo: 'What to do',
  nothingTodo: 'Nothing to do.',
  numbers: 'Numbers',
  previously: (total: string) => `before: ${total}`,
  leftOut: (count: string) => `${count} known left out`,
  more: (count: string) => `and ${count} more`,
  newHeadline: (count: number) =>
    count === 1 ? 'Something new has turned up' : `${count} new things have turned up`,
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
  empty: 'Loki answers, but has no lines for the period. Is the sender of the logs still running?',
  failedHeadline: 'The logs could not be read',
  silentSince: (time: string) => `No logs have arrived since about ${time}.`,
  checkSender: 'Loki answers. Is the sender of the logs still running?',
  unreadableSince: (time: string) => `This has been so since about ${time}.`,
  backHeadline: 'Logs arrive again',
  back: (time: string) => `They had been missing since about ${time}.`,
  ratedLater: 'The next daily report has the rating.',
  cut: '… shortened, the full report is saved.',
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
    status: 'Status',
    result: 'Result',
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
  newMark: 'neu',
  firstRun: 'Erster Lauf, das gibt es bereits',
  problems: 'Probleme bei diesem Lauf',
  todo: 'Was zu tun ist',
  nothingTodo: 'Nichts zu tun.',
  numbers: 'Zahlen',
  previously: (total) => `vorher: ${total}`,
  leftOut: (count) => `${count} bekannte ausgelassen`,
  more: (count) => `und ${count} weitere`,
  newHeadline: (count) =>
    count === 1 ? 'Etwas Neues ist aufgetaucht' : `${count} neue Dinge sind aufgetaucht`,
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
  empty:
    'Loki antwortet, hat für den Zeitraum aber keine Zeilen. Läuft der Absender der Logs noch?',
  failedHeadline: 'Die Logs konnten nicht gelesen werden',
  silentSince: (time) => `Seit etwa ${time} kommen keine Logs mehr an.`,
  checkSender: 'Loki antwortet. Läuft der Absender der Logs noch?',
  unreadableSince: (time) => `Das ist seit etwa ${time} so.`,
  backHeadline: 'Es kommen wieder Logs an',
  back: (time) => `Sie haben seit etwa ${time} gefehlt.`,
  ratedLater: 'Die Bewertung kommt mit dem nächsten Tagesbericht.',
  cut: '… gekürzt, der ganze Bericht ist gespeichert.',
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
    status: 'Status',
    result: 'Ergebnis',
  },
};

export const texts: Record<Language, Texts> = { en, de };
