// One word more for records that share a label.
//
// "Battle of Alexandria" is the label of two records, one of 30 BCE and one of 1801. A visitor who sees a list, a
// result of the search or a relation cannot tell which is meant. The label of such a record gets a word in brackets
// that says which one it is: the year of an event, the kind of a work, the place of a building, a museum or a group.
// The record whose article in the English Wikipedia bears the plain name keeps it: "Battle of the Nile" is the battle
// of 1798. The label of the source stays among the names, and the id of a record does not change.
//
// People keep their labels: the lists of the museum show their years. So do objects, whose museum gives the title.
// Of the places, hundreds of hamlets share a name, and their pages say the district: only a place whose article has a
// word more in its title takes that word ("Heliopolis, Cairo").
import type { Rec } from './types.ts';

/** The classes whose labels are told apart. */
export const TOLD_APART = new Set(['event', 'group', 'holder', 'monument', 'place', 'work']);

const bce = (y: number): string => (y < 0 ? `${-y} BCE` : String(y));
/** "1801", "30 BCE", "1299–1300", "48–47 BCE". */
function years(r: Rec): string | undefined {
  const a = r.start?.y, b = r.end?.y;
  if (a === undefined) return b === undefined ? undefined : bce(b);
  if (r.start!.p === 'century' || r.start!.p === 'millennium') return undefined;
  if (b === undefined || b === a) return bce(a);
  return a < 0 && b < 0 ? `${-a}–${bce(b)}` : `${bce(a)}–${bce(b)}`;
}

/** What a work is, in a word that a visitor knows. */
function workWord(r: Rec): string {
  const desc = r.desc ?? '';
  if (/\bnovel(?:la)?\b/i.test(desc)) return 'novel';
  if (/\bplay\b/i.test(desc) && r.kind !== 'film') return 'play';
  if (/\b(?:song|anthem)\b/i.test(desc)) return 'song';
  if (r.kind === 'film') return 'film';
  if (r.kind === 'television-series') return 'television series';
  if (r.kind === 'music') return 'music';
  return 'book';
}
const workYear = (r: Rec): string | undefined => (r.start ? years({ ...r, end: undefined }) : /^(\d{4})\b/.exec(r.desc ?? '')?.[1]);

/** The place in a description: "Mosque in Zagazig, Egypt", "Temple of Elephantine, Egypt", "Monastery … west of Qamula, Egypt". */
export function placeInDescription(desc: string | undefined): string | undefined {
  const m = /\b((?:north|south|east|west) of|near|in|of) ((?:(?:el|al|ad|ed)-)?\p{Lu}[^,;()]*?)(?:, \p{Lu}[^,;()]*)?$/u.exec(desc ?? '');
  if (!m || /^(?:Egypt|the |North|Northeast|Africa)/.test(m[2]!)) return undefined;
  const where = m[2]!.replace(/ (?:town|city|governorate)$/i, '');
  return /of$|near/.test(m[1]!) && m[1] !== 'of' ? `${m[1]} ${where}` : where;
}

/** The words in brackets, or after a comma, of the title of the English Wikipedia: "Al-Fath Mosque (Zagazig)" gives "Zagazig". */
export function wordOfTitle(label: string, title: string | undefined): string | undefined {
  const t = title?.replace(/_/g, ' ') ?? '';
  if (!t.toLowerCase().startsWith(label.toLowerCase())) return undefined;
  const rest = t.slice(label.length);
  const m = /^ \(([^()]+)\)$|^, (.+)$/.exec(rest);
  const word = m?.[1] ?? m?.[2];
  return word && word !== 'Egypt' && /^(?:\p{Lu}|ancient )/u.test(word) ? word : undefined;
}

/** The words that say which one a record is, the best first. */
function wordsOf(r: Rec, cls: string, labelOf: (id: string) => string | undefined): string[] {
  const out: (string | undefined)[] = [];
  if (cls === 'event') out.push(years(r));
  else if (cls === 'place') out.push(wordOfTitle(r.label, r.ext?.enwiki));
  else if (cls === 'work') {
    const [word, year] = [workWord(r), workYear(r)];
    out.push(word, year ? `${year} ${word}` : undefined);
  } else {
    out.push(wordOfTitle(r.label, r.ext?.enwiki), placeInDescription(r.desc));
    for (const [p, to] of r.rel ?? []) if (p === 'located_in') out.push(labelOf(to));
    out.push(years({ ...r, end: undefined }));
  }
  return [...new Set(out.filter((w): w is string => Boolean(w)))];
}

/**
 * Gives the records that share a label in one class a word more. `mine` are the records of the tool that calls;
 * `others` counts, by class and label, the records of other tools, which keep their labels. Returns what changed.
 */
export function tellApart(cls: string, mine: Rec[], labelOf: (id: string) => string | undefined, others: (label: string) => boolean = () => false): { id: string; from: string; to: string }[] {
  const changed: { id: string; from: string; to: string }[] = [];
  if (!TOLD_APART.has(cls)) return changed;
  const groups = new Map<string, Rec[]>();
  for (const r of mine) { const k = r.label.toLowerCase(); (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  for (const [key, recs] of groups) {
    if (recs.length < 2 && !others(key)) continue;
    // One record at most keeps the plain label: the one whose article bears it.
    const plain = others(key) ? undefined : recs.find((r) => r.ext?.enwiki?.replace(/_/g, ' ').toLowerCase() === key);
    const words = new Map(recs.map((r) => [r, wordsOf(r, cls, labelOf)]));
    for (const r of recs) {
      if (r === plain || r.label.endsWith(')')) continue;
      // The first word that no other record of the label has among its first choices.
      const word = words.get(r)!.find((w) => !recs.some((o) => o !== r && words.get(o)!.includes(w)));
      // Two events of one year: the title of the article, where it has the label in it ("Second Siege of El Arish").
      const title = cls === 'event' && r.ext?.enwiki?.toLowerCase().includes(key) && !/\(/.test(r.ext.enwiki) ? r.ext.enwiki : undefined;
      if (!word && !title) continue;
      const to = word ? `${r.label} (${word})` : title!;
      changed.push({ id: r.id, from: r.label, to });
      const s = Math.max(0, r.src.findIndex((x) => x.id === 'source/wikidata'));
      r.names = [...(r.names ?? []), { t: r.label, lang: 'en', type: 'variant', s }];
      r.label = to;
    }
  }
  return changed;
}

/** A port in a list of ports has the name of its town only: "Bur Said" gets its word, "Damietta Port" and "Zeit Bay Terminal" have one. */
export const portLabel = (label: string): string => (/port|harbou?r|terminal|marina|(?<!\p{L})m[iī]n[aā]['’ʼ]?h?(?!\p{L})/iu.test(label) ? label : `${label} port`);
