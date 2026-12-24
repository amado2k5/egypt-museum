// What an early photograph, a painting or a plate shows, by the words of its title. The table is read by hand
// (schema/early-pictures/photograph-names.json); the plates of the Description de l'Égypte have a table of their
// own, for their titles are French and their chapters matter (tools/ingest/lib/description-plates.ts).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';

export type NameEntry = { find: string[]; not?: string[]; sets?: string[]; text?: boolean; to: string[]; as?: 'about'; rest?: boolean; why: string };
type Rule = Omit<NameEntry, 'find' | 'not'> & { find: RegExp[]; not: RegExp[] };

let table: Rule[] | undefined;
const rulesOf = (names: NameEntry[]): Rule[] => names.map((e) => ({ ...e, find: e.find.map((x) => new RegExp(x, 'u')), not: (e.not ?? []).map((x) => new RegExp(x, 'u')) }));
function rules(): Rule[] {
  table ??= rulesOf((JSON.parse(readFileSync(join(ROOT, 'schema', 'early-pictures', 'photograph-names.json'), 'utf8')) as { names: NameEntry[] }).names);
  return table;
}

/** Small letters without accents: "Médinet-Abou" gives "medinet-abou". */
export function plainTitle(s: string): string {
  return s.normalize('NFD').replace(/(?<=[a-z])\p{M}/giu, '').normalize('NFC').toLowerCase();
}

/** The longest title that a page shows for a picture whose label is cut. */
const TITLE_MAX = 170;

/** The whole title: a label that is cut with "…" gives way to the text of the picture, when that text begins with the same words. */
export function wholeTitle(label: string, desc?: string): string {
  const bare = (s: string) => plainTitle(s).replace(/[^\p{L}\p{N}]/gu, '');
  if (!desc || !label.endsWith('…') || !bare(desc).startsWith(bare(label.slice(0, -1)).slice(0, 24))) return label;
  const text = desc.replace(/\s+/g, ' ').trim();
  return text.length <= TITLE_MAX ? text : label;
}

/** The ids of the records that a picture shows, and of those that it only belongs to, by the words of its title. */
export function namedIn(label: string, desc: string | undefined, set: string, names?: NameEntry[]): { shows: string[]; about: string[] } {
  const title = plainTitle(`${label} ${wholeTitle(label, desc)}`);
  const text = plainTitle(`${label} ${desc ?? ''}`);
  const shows: string[] = [];
  const about: string[] = [];
  for (const wide of [false, true]) {
    if (wide && shows.length + about.length) break;
    for (const e of names ? rulesOf(names) : rules()) {
      if (Boolean(e.rest) !== wide || (e.sets && !e.sets.includes(set))) continue;
      const s = e.text ? text : title;
      if (!e.find.some((x) => x.test(s)) || e.not.some((x) => x.test(s))) continue;
      const list = e.as === 'about' ? about : shows;
      for (const id of e.to) if (!list.includes(id)) list.push(id);
    }
  }
  return { shows, about: about.filter((id) => !shows.includes(id)) };
}
