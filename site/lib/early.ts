// The gallery "Early pictures of Egypt": which media records belong to it, in which order they stand, what each
// one shows, and the pair "then and now". Pure functions over the store; the pages are in templates/pictures.ts.
// Design: docs/engineering/17-plates.md.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { cut } from '../scripts/search-keys.js';
import { namedIn, wholeTitle } from './early-names.ts';
import type { R, Store } from './store.ts';

export const PICTURES = '/collection/pictures/';
/** The plates of the book: the one set that has chapters of its own. */
export const BOOK = 'description-de-l-egypte';

export type Says = { has: string; when: string; year: number };
export type EarlySet = {
  id: string; label: string; title: string; lede: string;
  /** The words for its pictures: "plate", "plates". */
  one: string; many: string;
  /** The last year that the date of a picture of this set may give. */
  last: number;
  says?: Says[];
  strip?: string[];
  /** True for the set that is one book, with chapters. */
  book?: boolean;
  /** The last part of the ids of the pictures that the page of the set shows first. */
  start?: string[];
};
export type Chapter = {
  id: string; label: string; group: string; intro: string; links?: 'things' | 'people';
  /** The stories that tell more about the subject of the chapter (record ids). */
  read?: string[];
};
export type ChapterGroup = { id: string; label: string };

export type EarlyPicture = {
  r: R;
  set: EarlySet;
  url: string;
  /** The title that the page shows. */
  title: string;
  /** The date as the source gives it, or as the words of the source tell it. */
  when: string;
  year: number;
  /** True when the date is read from words of the source, and not from its date field. */
  fromWords?: boolean;
  /** The records that the picture shows, and those that it only belongs to. */
  shows: R[];
  about: R[];
  /** The chapter of the book, for a plate. */
  chapter?: string;
  prev?: EarlyPicture;
  next?: EarlyPicture;
};

export type SetPictures = {
  set: EarlySet; list: EarlyPicture[];
  /** The records of the set that are not early pictures by their own words. */
  out: number;
  /** The records of the set that the museum does not show, because they are figures of prophets or Companions. */
  hidden: number;
};
export type Gallery = {
  sets: SetPictures[];
  byId: Map<string, EarlyPicture>;
  /** The early pictures of a record, the best view first. */
  of: Map<string, EarlyPicture[]>;
  chapters: Chapter[];
  groups: ChapterGroup[];
};

/** What the look at the pairs of "Then and now" decided for a record: these two pictures, or no pair. */
export type PairChoice = { then: string; now: string } | 'none';

type Files = { strip: string[]; sets: EarlySet[]; chapters: Chapter[]; groups: ChapterGroup[]; pairs: Map<string, PairChoice> };
let files: Files | undefined;
function config(): Files {
  if (!files) {
    const read = (name: string) => JSON.parse(readFileSync(join(ROOT, 'schema', 'early-pictures', name), 'utf8'));
    const { strip, sets } = read('sets.json');
    const { chapters, groups } = read('chapters.json');
    const looked = read('pairs.json') as { pairs: { id: string; then: string; now: string }[]; none: { ids: string[] }[] };
    const pairs = new Map<string, PairChoice>();
    for (const { id, then, now } of looked.pairs) pairs.set(id, { then, now });
    for (const { ids } of looked.none) for (const id of ids) {
      if (pairs.has(id)) throw new Error(`schema/early-pictures/pairs.json names ${id} twice`);
      pairs.set(id, 'none');
    }
    files = { strip, sets, chapters, groups, pairs };
  }
  return files;
}

type Media = Pick<R, 'label' | 'names' | 'desc' | 'facts' | 'credit'>;
const factOf = (r: Pick<R, 'facts'>, k: string): string | undefined => {
  const v = r.facts?.find((f) => f.k === k)?.v;
  return v === undefined ? undefined : String(v).trim();
};

/** The day and the hour that a camera or a scanner writes ("2017-11-14 14:14:38"): not the date of an old picture. */
const CLOCK = /\d{4}-\d\d-\d\d \d\d:\d\d/;
const CENTURY = /\b(1[5-9])th[ -]century\b/i;

/** The last year that a date in words can mean: "ca. 1870 - ca. 1898" gives 1898, "19th century" gives 1900. */
export function lastYearOf(date: string): number | undefined {
  if (CLOCK.test(date) && !/ 00:00(:00)?$/.test(date)) return undefined;
  const years = [...date.matchAll(/(?<!\d)(1[5-9]\d\d|20\d\d)s?(?!\d)/g)].map((m) => Number(m[1]) + (m[0].endsWith('s') ? 9 : 0));
  if (years.length) return Math.max(...years);
  const c = CENTURY.exec(date);
  return c ? Number(c[1]) * 100 : undefined;
}

/** The hour 00:00:00 that a database adds to a year says nothing: "1857-01-01 00:00:00" is the year 1857. */
function dateWords(date: string): string {
  return date.replace(/ 00:00(:00)?/g, '').replace(/\b(\d{4})-01-01\b/g, '$1');
}

/**
 * The date of a picture when its own record says that it is early, else undefined. First the date that the source
 * gives, when it is not later than the set allows. A scan often carries only the day of the scan; then words of
 * the source count: those that the set names (`says`), or "c. 1858" in the text of a picture that has no date.
 */
export function earlyDate(r: Media, set: Pick<EarlySet, 'last' | 'says'>): { when: string; year: number; fromWords?: boolean } | undefined {
  const date = factOf(r, 'date') ?? factOf(r, 'date that the library gives');
  const year = date ? lastYearOf(date) : undefined;
  if (year !== undefined && year <= set.last) return { when: dateWords(date!), year };
  const words = [...(r.names ?? []).map((n) => n.t), r.label, r.desc, factOf(r, 'author')].filter(Boolean).join('\n');
  for (const s of set.says ?? []) if (words.includes(s.has)) return { when: s.when, year: s.year, fromWords: true };
  if (!date) {
    const m = /\b(?:c\.|ca\.|circa) ?(1[5-9]\d\d)\b/.exec(words);
    if (m && Number(m[1]) <= set.last) return { when: `about ${m[1]}`, year: Number(m[1]), fromWords: true };
  }
  return undefined;
}

/** The title of a picture without the parts of a file name ("LCCN2004666823", "RP-F-F25401-AG"). */
export function shortTitle(label: string, strip: string[]): string {
  let s = label.replace(/_/g, ' ').replace(/(?<=[\p{L}\d])&(?=\p{L})/gu, ' & ').trim();
  for (let again = true; again;) {
    again = false;
    for (const x of strip) {
      const t = s.replace(new RegExp(x, 'u'), '').trim();
      if (t && t !== s) { s = t; again = true; }
    }
  }
  return s;
}

/** A title of the source for the page of a picture: the title of a plate as it stands, that of a photograph without the parts of a file name. */
export function titleAtSource(p: Pick<EarlyPicture, 'set'>, title: string): string {
  return p.set.book ? title : shortTitle(title, [...(p.set.strip ?? []), ...config().strip]);
}

/** The last part of the address of a picture: the number of its library or of its page, as in its id. */
export function pictureSlug(id: string): string {
  return id.slice(id.indexOf('/') + 1).replace(/^[a-z]+-/, '');
}

/** A picture that may be shown: it has files, and it is not a depiction of a prophet or a Companion. */
const showable = (r: R): boolean => Boolean(r.file) && !r.flags?.includes('prophet-depiction');
/** A person whom no page of the museum shows: a prophet or a Companion. */
const neverShown = (r: Pick<R, 'flags'>): boolean => Boolean(r.flags?.includes('no-depiction'));
const veiled = (r: R): boolean => Boolean(r.flags?.includes('human-remains'));

/** 0 for a view, 1 for another picture, 2 for a picture behind the notice: a view says most about a place. */
function viewRank(p: EarlyPicture): number {
  if (veiled(p.r)) return 2;
  if (!p.set.book) return 0;
  return isView(p) ? 0 : 1;
}

/** True when the title of a plate says that it is a view: "Vue générale", "Vue perspective". */
export function isView(p: Pick<EarlyPicture, 'r' | 'set'>): boolean {
  return !p.set.book || (p.r.names ?? []).some((n) => /(^|[^\p{L}])vues?([^\p{L}]|$)/iu.test(n.t));
}

const cache = new WeakMap<Store, Gallery>();

/** The gallery of a store. Every picture gets its address (`r.url`), so that the search and the lists can link to it. */
export function gallery(store: Store): Gallery {
  const hit = cache.get(store);
  if (hit) return hit;
  const { strip, sets, chapters, groups } = config();
  const media = store.byClass.get('media') ?? [];
  const bySet = new Map<string, R[]>();
  for (const r of media) {
    const s = r.x?.set;
    if (typeof s === 'string') { const l = bySet.get(s); if (l) l.push(r); else bySet.set(s, [r]); }
  }
  // The records that name a picture as theirs (`img`, from the record or from the picture links).
  const users = new Map<string, R[]>();
  for (const [cls, list] of store.byClass) {
    // A story uses a picture to tell something; the picture does not show the story.
    if (cls === 'media' || cls === 'story' || !store.schema.classes[cls]?.page) continue;
    // A person who is never shown (the flag `no-depiction`) is not what a picture shows, whatever a list says.
    for (const r of list) if (!neverShown(r)) for (const m of r.img ?? []) { const l = users.get(m); if (l) l.push(r); else users.set(m, [r]); }
  }
  const chapterAt = new Map(chapters.map((c, i) => [c.id, i]));
  const g: Gallery = { sets: [], byId: new Map(), of: new Map(), chapters, groups };
  for (const set of sets) {
    const all = bySet.get(set.id) ?? [];
    const list: EarlyPicture[] = [];
    let out = 0;
    let hidden = 0;
    for (const r of all) {
      if (r.flags?.includes('prophet-depiction')) { hidden++; continue; }
      if (!r.file) continue;
      const d: ReturnType<typeof earlyDate> = set.book ? { when: factOf(r, 'date that the library gives') ?? '', year: lastYearOf(factOf(r, 'date that the library gives') ?? '') ?? 1809 } : earlyDate(r, set);
      if (!d) { out++; continue; }
      const linked = (p: string) => (r.rel ?? []).filter((e) => e[0] === p).map((e) => store.byId.get(e[1])).filter((x): x is R => Boolean(x) && !neverShown(x!));
      const shows = linked('depicts');
      for (const x of users.get(r.id) ?? []) if (!shows.includes(x)) shows.push(x);
      const about = [...linked('related_to'), ...linked('about')];
      if (!set.book) {
        // A picture with an English title of ours keeps the title of its source as a name: the table reads that one.
        const own = r.names?.[0]?.t;
        const named = namedIn(own ?? r.label, own ? `${own} ${r.desc ?? ''}` : r.desc, set.id);
        for (const [ids, to] of [[named.shows, shows], [named.about, about]] as const) {
          for (const id of ids) {
            const x = store.byId.get(id);
            if (!x) throw new Error(`schema/early-pictures/photograph-names.json names ${id}, which is no record`);
            if (!to.includes(x) && !neverShown(x)) to.push(x);
          }
        }
      }
      const chapter = set.book ? String(r.x?.chapter) : undefined;
      if (chapter !== undefined && !chapterAt.has(chapter)) throw new Error(`${r.id} names the chapter "${chapter}", which schema/early-pictures/chapters.json does not have`);
      list.push({
        r, set, url: `${PICTURES}${set.id}/${pictureSlug(r.id)}/`, title: set.book ? r.label : shortTitle(wholeTitle(r.label, r.desc), [...(set.strip ?? []), ...strip]),
        when: d.when, year: d.year, ...(d.fromWords ? { fromWords: true } : {}), shows, about: about.filter((x) => !shows.includes(x)), ...(chapter ? { chapter } : {}),
      });
    }
    if (!list.length) continue;
    list.sort(set.book ? (a, b) => Number(a.r.x?.rank) - Number(b.r.x?.rank) || (a.r.id < b.r.id ? -1 : 1) : alongRiver);
    list.forEach((p, i) => {
      if (i > 0) p.prev = list[i - 1];
      if (i < list.length - 1) p.next = list[i + 1];
      p.r.url = p.url;
      if (g.byId.has(p.r.id)) throw new Error(`${p.r.id} is in two sets of the gallery`);
      g.byId.set(p.r.id, p);
      for (const x of p.shows) { const l = g.of.get(x.id); if (l) l.push(p); else g.of.set(x.id, [p]); }
    });
    g.sets.push({ set, list, out, hidden });
  }
  for (const [id, l] of g.of) g.of.set(id, mixed(l));
  cache.set(store, g);
  return g;
}

/** Along the river from south to north by the place that a picture shows; then the pictures without a place. */
function alongRiver(a: EarlyPicture, b: EarlyPicture): number {
  const km = (p: EarlyPicture) => p.shows.find((x) => x.rk !== undefined)?.rk ?? Infinity;
  const ka = km(a);
  const kb = km(b);
  if (ka !== kb) return ka < kb ? -1 : 1;
  const ta = cut(a.title).sq;
  const tb = cut(b.title).sq;
  return ta < tb ? -1 : ta > tb ? 1 : a.r.id < b.r.id ? -1 : 1;
}

/** The pictures of one record: views first, and one of each set in turn, so that the first six are not all of one kind. */
function mixed(list: EarlyPicture[]): EarlyPicture[] {
  const out: EarlyPicture[] = [];
  for (const rank of [0, 1, 2]) {
    const bySet = new Map<string, EarlyPicture[]>();
    for (const p of list) if (viewRank(p) === rank) { const l = bySet.get(p.set.id); if (l) l.push(p); else bySet.set(p.set.id, [p]); }
    const rows = [...bySet.values()];
    for (let i = 0; rows.some((l) => i < l.length); i++) for (const l of rows) if (l[i]) out.push(l[i]);
  }
  return out;
}

/** The name of the place in the book, in words: "Antiquities, volume 1, plate 96". */
export function placeInBook(p: EarlyPicture): string {
  return factOf(p.r, 'place in the book') ?? '';
}

/**
 * Other names for the search: the records that a picture shows, when the titles of the picture do not hold their
 * name. The plate "Esna: elevation of the portico" is so found by "Temple of Khnum".
 */
export function searchNames(p: EarlyPicture): string[] {
  const have = new Set([p.title, p.r.label, ...(p.r.names ?? []).map((n) => n.t)].flatMap((t) => cut(t).kept));
  return p.shows.filter((x) => !cut(x.label).kept.every((w: string) => have.has(w))).map((x) => `${x.label}: ${p.set.one}`);
}

/** The first year of a picture that "now" can mean. */
export const NOW_FROM = 1960;

export type Pair = { then: EarlyPicture; now: R; nowWhen: string };

/** The pairs that a person looked at (`schema/early-pictures/pairs.json`), by the id of the record. */
export function pairChoices(): Map<string, PairChoice> {
  return config().pairs;
}

/**
 * A plate and a photograph of our time of one monument, or undefined. The plate must be a view, for a plan beside
 * a photograph shows no change; the photograph must be a picture of the record itself that carries its date. The
 * picture that leads the page is taken last: it stands above already, and a page does not show one picture twice.
 * A rule cannot see whether the two show the same thing: the look at the pairs chooses two pictures or refuses the
 * pair, and a test asks for that look.
 */
export function thenAndNow(store: Store, r: Pick<R, 'id' | 'img' | 'flags'>, choices: Map<string, PairChoice> = config().pairs): Pair | undefined {
  const choice = choices.get(r.id);
  if (choice === 'none') return undefined;
  const g = gallery(store);
  const then = (g.of.get(r.id) ?? []).find((p) => p.set.book && isView(p) && !veiled(p.r) && p.when && (!choice || p.r.id === choice.then));
  if (!then) return undefined;
  for (const id of [...(r.img ?? []).slice(1), ...(r.img ?? []).slice(0, 1)]) {
    if (choice && id !== choice.now) continue;
    const m = store.byId.get(id);
    if (!m || m.cls !== 'media' || !showable(m) || veiled(m) || !['image', 'photograph'].includes(m.kind) || g.byId.has(id)) continue;
    const date = factOf(m, 'date');
    const y = date && /(?<!\d)(19[6-9]\d|20\d\d)(?!\d)/.exec(date);
    if (y && !/(?<!\d)1[5-9]\d\d(?!\d)/.test(date!.replace(/19[6-9]\d/g, ''))) return { then, now: m, nowWhen: y[1] };
  }
  return undefined;
}

/** The stories that tell more about the subject of a chapter. An id without a story stops the build. */
export function storiesOf(store: Store, c: Chapter | undefined): R[] {
  return (c?.read ?? []).map((id) => {
    const r = store.byId.get(id);
    if (!r) throw new Error(`schema/early-pictures/chapters.json names ${id}, which is no record`);
    return r;
  });
}

/** The first and the last year of the pictures of a list. */
export function yearsOf(list: EarlyPicture[]): [number, number] {
  const ys = list.map((p) => p.year);
  return [ys.reduce((a, b) => Math.min(a, b), Infinity), ys.reduce((a, b) => Math.max(a, b), -Infinity)];
}

/** Where a picture stands on the river: the chapter for a plate, the kilometre for another picture. */
function stopOf(g: Gallery, p: EarlyPicture): string | undefined {
  if (p.set.book) return g.chapters.find((c) => c.id === p.chapter)?.group === 'river' ? p.chapter : undefined;
  const km = p.shows.find((x) => x.rk !== undefined)?.rk;
  return km === undefined ? undefined : String(km);
}

/**
 * The next place upstream and downstream of a picture: the first picture of the place before and of the place
 * after it in the order of its set. A picture that is not of a place on the river has none.
 */
export function riverSteps(g: Gallery, p: EarlyPicture): { up?: EarlyPicture; down?: EarlyPicture } {
  const here = stopOf(g, p);
  if (here === undefined) return {};
  let up = p.prev;
  while (up && stopOf(g, up) === here) up = up.prev;
  const there = up && stopOf(g, up);
  if (there === undefined) up = undefined;
  while (up?.prev && stopOf(g, up.prev) === there) up = up.prev;
  let down = p.next;
  while (down && stopOf(g, down) === here) down = down.next;
  if (down && stopOf(g, down) === undefined) down = undefined;
  return { up, down };
}

export type BookPart = { slug: string; label: string; list: EarlyPicture[] };
const PART_NAMES: Record<string, string> = { antiquities: 'Antiquities', 'modern-state': 'Modern State', 'natural-history': 'Natural History', atlas: 'Atlas' };
const VOLUMES = new Set(['antiquities', 'modern-state']);

/** The plates of the book by part and volume, each list in the order of the book: by plate number. */
export function bookParts(list: EarlyPicture[]): BookPart[] {
  const parts = new Map<string, BookPart>();
  const x = (p: EarlyPicture) => p.r.x as { part: string; vol?: number; group?: string; plate?: string; rank: number };
  const firstOf = new Map<string, number>();
  for (const p of list) { const k = `${x(p).part}|${x(p).group ?? ''}`; firstOf.set(k, Math.min(firstOf.get(k) ?? Infinity, x(p).rank)); }
  for (const p of list) {
    const { part, vol } = x(p);
    if (!PART_NAMES[part]) throw new Error(`${p.r.id} is of the part "${part}", which site/lib/early.ts does not know`);
    const slug = vol ? `${part}-${vol}` : part;
    const label = vol ? `${PART_NAMES[part]}, volume ${vol}` : VOLUMES.has(part) ? `${PART_NAMES[part]}, volume not named` : PART_NAMES[part];
    const b = parts.get(slug);
    if (b) b.list.push(p); else parts.set(slug, { slug, label, list: [p] });
  }
  const plate = (p: EarlyPicture) => { const m = /^\d+/.exec(x(p).plate ?? ''); return m ? Number(m[0]) : 0; };
  const group = (p: EarlyPicture) => (x(p).group ? firstOf.get(`${x(p).part}|${x(p).group}`)! : 0);
  const names = Object.keys(PART_NAMES);
  for (const b of parts.values()) b.list.sort((p, q) => group(p) - group(q) || plate(p) - plate(q) || (String(x(p).plate) < String(x(q).plate) ? -1 : String(x(p).plate) > String(x(q).plate) ? 1 : x(p).rank - x(q).rank));
  const at = (b: BookPart) => { const { part, vol } = x(b.list[0]); return names.indexOf(part) * 100 + (vol ?? 99); };
  return [...parts.values()].sort((a, b) => at(a) - at(b));
}

/** Cuts a list into pages. A last page with few pictures would stand alone, so it joins the page before it. */
export function cutPages<T>(list: T[], per: number, few = 10): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += per) out.push(list.slice(i, i + per));
  if (out.length > 1 && out[out.length - 1].length <= few) out[out.length - 2].push(...out.pop()!);
  return out;
}

/** What kind of picture it is and where it stands, in one line for a list of search results. */
export function pictureHint(p: EarlyPicture): string {
  if (p.set.book) return [`${p.set.one.charAt(0).toUpperCase()}${p.set.one.slice(1)}`, p.set.label, placeInBook(p)].filter(Boolean).join(' · ');
  return [`Early ${p.set.one}`, p.set.label, p.when].filter(Boolean).join(' · ');
}

/** Cuts a text of many parts into pieces that are short enough to be names: at its sentences, then at its commas. */
export function pieces(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max + 1);
    const cutAt = [/^[\s\S]*[.;:](?=\s)/, /^[\s\S]*,(?=\s)/, /^[\s\S]*(?=\s)/].map((re) => re.exec(head)?.[0].length ?? 0).find((n) => n > max / 4) ?? max;
    out.push(rest.slice(0, cutAt).trim());
    rest = rest.slice(cutAt).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** The names by which the search finds a picture: its titles, a long title in pieces, and the records it shows. */
export function pictureNames(p: EarlyPicture, max: number): { t: string; lang: string }[] {
  const titles = [...(p.title === p.r.label ? [] : [{ t: p.r.label, lang: 'en' }]), ...(p.r.names ?? [])];
  return [...titles.flatMap((n) => pieces(n.t, max).map((t) => ({ t, lang: n.lang }))), ...searchNames(p).map((t) => ({ t, lang: 'en' }))];
}
