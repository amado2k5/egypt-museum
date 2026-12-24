// The house style of labels and descriptions that come from a source: a first capital, and one way to write the eras.
// The names of a record (`names`) and its facts keep the text as the source wrote it.

const ERA_BEFORE = String.raw`(?:\d|\b[Cc]entury|\b[Cc]enturies|\bmillennium|\bmillennia|\bcent\.)`;

/** "332BC-642AD" becomes "332 BCE-642 CE", "AD 300-700" becomes "300-700 CE". A "BC" that is no era stays ("Vancouver, BC"). */
export function eras(text: string): string {
  return text
    // With points: "B.C.E.", "305–283 B.C.", "B.C. 146", "A.D. 300". A point that ends the sentence stays.
    .replace(/\bB\.\s?C\.\s?E\b\.?(?=[\s,;)\]]+[\p{Ll}\d(]|[,;)\]])/gu, 'BCE').replace(/\bB\.\s?C\.\s?E\b/g, 'BCE')
    .replace(new RegExp(String.raw`(?<=${ERA_BEFORE}\s?)B\.\s?C\b\.?(?=[\s,;)\]–-]+[\p{Ll}\d(]|[,;)\]–-])`, 'gui'), 'BC').replace(new RegExp(String.raw`(?<=${ERA_BEFORE}\s?)B\.\s?C\b`, 'gi'), 'BC')
    .replace(/\bB\.\s?C\.\s(\d{1,4})(?!\d)/g, '$1 BCE')
    .replace(/\bA\.\s?D\.\s(?=\d)/g, 'AD ')
    .replace(new RegExp(String.raw`(?<=${ERA_BEFORE})\s?BC(?![A-Za-z])`, 'gi'), ' BCE')
    .replace(/\bBC(?=\s\d)/g, 'BCE')
    .replace(/\bAD\s(\d+(?:st|nd|rd|th)(?:\s?[–-]\s?\d+(?:st|nd|rd|th))?\s(?:century|centuries))/g, '$1 CE')
    .replace(/\bAD\s(\d{1,4}(?:\s?[–/-]\s?\d{1,4})?)(?!\d)/g, '$1 CE')
    .replace(new RegExp(String.raw`(?<=${ERA_BEFORE})\s?AD(?![A-Za-z])`, 'g'), ' CE')
    // A year before the common era that a catalogue wrote as a negative number: "-1539-1292 BCE".
    .replace(/(^|[\s(])-(\d{1,4})\s?[–-]\s?-?(\d{1,4}) BCE/g, '$1$2–$3 BCE');
}

/**
 * A label starts with a capital: "mosque of Mirza" becomes "Mosque of Mirza". The Arabic article keeps its small
 * letter ("al-Azhar"), and so does a name that is written so on purpose ("iPhone"). The name of a person without any
 * capital gets one for each word.
 */
export function capital(cls: string, label: string): string {
  if (!/^\p{Ll}/u.test(label) || cls === 'sign') return label;
  if (/^(?:a[ltnsrzd]|ash|adh|ath|el)-/.test(label) || /^\p{Ll}\p{Lu}/u.test(label)) return label;
  const up = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  if (cls === 'person' && !/\p{Lu}/u.test(label)) return label.split(' ').map((w) => (/^(?:al|el|de|von|van|bint|ibn|bin)(?:-|$)/.test(w) && w !== label.split(' ')[0] ? w : up(w))).join(' ');
  return up(label.replace(/^ae\b/, 'AE'));
}

/** The mark of a link inside a text of islam.museum, "[[work/slug|The title]]", gives its words. */
export const linkWords = (text: string): string => text.replace(/\[\[[^\]|]*\|([^\]]+)\]\]/g, '$1');

/** A description that starts with a code of its source or with a capital "circa": "= Q12 — a village" becomes "A village". */
export const opening = (text: string): string => text.replace(/^=?\s?Q\d+\s[—–-]\s(\p{L})/u, (_, c: string) => c.toUpperCase()).replace(/^C\.\s?(?=\d{3,4}\b)/, 'c. ');

/** Changes the label, the description and the summary of a record in place. The title of a book stays as it is printed. */
export function houseStyle(rec: Record<string, unknown>): void {
  const cls = String(rec.id).split('/')[0];
  if (typeof rec.label === 'string') rec.label = capital(cls, cls === 'source' || cls === 'work' ? rec.label : eras(rec.label));
  if (typeof rec.desc === 'string') rec.desc = linkWords(cls === 'source' ? rec.desc : opening(eras(rec.desc)));
  const x = rec.x as Record<string, unknown> | undefined;
  if (x && typeof x.summary === 'string') x.summary = linkWords(x.summary);
}
