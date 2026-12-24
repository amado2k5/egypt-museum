// English titles for pictures and objects whose title at the source is Dutch, French, German or another language.
//
// The museum speaks English, and a caption is also the alternative text of its picture. The table
// `schema/english-titles.json` gives the English title of each of these records, written by hand from the words of
// the source. The title of the source is not lost: it becomes a name of the record with its language, so the page
// shows it, the search finds it, and the gallery of early pictures reads its place names from it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

/**
 * `own` is true when the source describes the picture in English: then that description stays. An English title of the
 * source is replaced only with a reason (`why`), for example when it calls people by a word that degrades them, or when
 * it does not say what the picture shows ("Hawass.jpg", or the letters of an auction house for a coin).
 */
export type EnglishTitle = { id: string; lang: string; en: string; own?: true; why?: string };
export const TITLES_FILE = join('schema', 'english-titles.json');
/** The longest title that a caption shows whole. */
export const TITLE_LIMIT = 90;

let table: Map<string, EnglishTitle> | undefined;
export function englishTitles(): Map<string, EnglishTitle> {
  if (!table) {
    const file = JSON.parse(readFileSync(join(ROOT, TITLES_FILE), 'utf8')) as { titles: EnglishTitle[] };
    const wrong = titleProblems(file.titles);
    if (wrong.length) throw new Error(`${TITLES_FILE}:\n  ${wrong.join('\n  ')}`);
    table = new Map(file.titles.map((t) => [t.id, t]));
  }
  return table;
}

/** What is wrong with the entries of the table, in words. */
export function titleProblems(titles: EnglishTitle[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of titles) {
    if (!/^(?:media|object)\/[a-z0-9-]+$/.test(t.id ?? '')) out.push(`"${t.id}" is not the id of a picture or of an object`);
    if (seen.has(t.id)) out.push(`${t.id} is there twice`);
    seen.add(t.id);
    if (!/^[a-z]{2}$/.test(t.lang ?? '') || (t.lang === 'en' && !t.why)) out.push(`${t.id}: "lang" must be the code of the language of the source, two letters, and "en" only with a reason ("why")`);
    if (typeof t.en !== 'string' || !t.en.trim() || t.en !== t.en.trim()) out.push(`${t.id}: "en" must be the English title`);
    else if (t.en.length > TITLE_LIMIT) out.push(`${t.id}: the English title is longer than ${TITLE_LIMIT} letters`);
  }
  return out;
}

type Line = { id?: unknown; label?: unknown; desc?: unknown; names?: unknown; src?: unknown };

/** The whole title at the source: a label that was cut with "…" gives way to the name of the file or to the description. */
export function sourceTitle(rec: Line): string {
  const label = String(rec.label ?? '');
  if (!label.endsWith('…')) return label;
  const start = label.slice(0, 24);
  const loc = String((rec.src as { loc?: string }[] | undefined)?.[0]?.loc ?? '')
    .replace(/^File:/, '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const desc = String(rec.desc ?? '');
  const at = desc.indexOf(start);
  return loc.startsWith(start) ? loc : at >= 0 && at < 20 ? desc.slice(at) : label;
}

/**
 * The entry of a record. The one picture of a later object ("media/later-met-261844") has the title of its object
 * ("object/met-261844"), so the table names the object alone.
 */
export function titleOf(id: string, titles: Map<string, EnglishTitle> = englishTitles()): EnglishTitle | undefined {
  return titles.get(id) ?? (id.startsWith('media/later-') ? titles.get(`object/${id.slice('media/later-'.length)}`) : undefined);
}

/** Puts the English title on a record of the table, once: a record that has it already stays as it is. */
export function englishTitle(rec: Line, titles: Map<string, EnglishTitle> = englishTitles()): void {
  const t = titleOf(String(rec.id), titles);
  if (!t || rec.label === t.en) return;
  const names = Array.isArray(rec.names) ? (rec.names as { t: string; lang: string }[]) : [];
  const old = sourceTitle(rec);
  if (!names.some((n) => n.t === old)) rec.names = [{ t: old, lang: t.lang }, ...names];
  if (String(rec.id).startsWith('media/') && !t.own) rec.desc = t.en;
  rec.label = t.en;
}
