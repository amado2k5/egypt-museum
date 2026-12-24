// What tells apart the records that share a name. 4,138 objects are called "Amulet", and nine villages "Al-Rawda":
// a tab of the browser, a list of answers in a search engine and a citation need more than the name. An object adds
// the museum that holds it and the number there; a person the years; a place the district (decision D290).
import type { R, Store } from './store.ts';
import { date } from './dates.ts';
import { kindLabel, museumNumber, years } from '../templates/parts.ts';

/** The short name of a museum, for a title. A museum that is not here gives its own name, without "The". */
const SHORT: Record<string, string> = {
  'holder/nmnh': 'Smithsonian NMNH',
  'holder/nmah': 'Smithsonian NMAH',
  'holder/freer-sackler': 'National Museum of Asian Art',
  'holder/cooper-hewitt': 'Cooper Hewitt',
  'holder/petrie-museum': 'Petrie Museum',
  'holder/musee-dart-et-dhistoire-geneve': 'Musée d’Art et d’Histoire, Geneva',
  'holder/department-of-egyptian-antiquities-of-the-louvre': 'Louvre',
  'holder/department-of-islamic-arts-of-the-louvre': 'Louvre',
  'holder/department-of-near-eastern-antiquities-of-the-louvre': 'Louvre',
  'holder/met': 'The Met',
};

/** "Penn Museum 29-81-166", "Louvre E 3024"; the museum alone when it gave no number. Empty for a record that is no object. */
export function shortKeptBy(store: Store, r: R): string {
  if (r.cls !== 'object') return '';
  const id = r.rel?.find((e) => e[0] === 'held_by')?.[1];
  const holder = id ? SHORT[id] ?? store.byId.get(id)?.label.replace(/^The /, '') : undefined;
  return [holder, museumNumber(r)].filter(Boolean).join(' ');
}

/** What a record can say of itself beside its name, the strongest first. */
function partsOf(store: Store, r: R): string[] {
  const kind = kindLabel(store, r);
  const units = [...(r.within ?? [])].reverse().map((id) => store.byId.get(id)?.label ?? '');
  // The line of a record is a good mark when it is short: "Ancient Egyptian vizier".
  const line = r.desc && r.desc.length <= 70 ? r.desc.replace(/\.$/, '') : '';
  const when = years(r);
  const fact = (k: string) => String(r.facts?.find((f) => f.k === k)?.v ?? '');
  // A name of a library catalogue ends with the dates of the person, and an imprint with a revision or a place.
  const short = (v: string) => { const x = v.split(';')[0]!.replace(/\([^)]*\)|,? *\d{4}.*$|, revision .*$/g, (m) => (m.startsWith('(') ? m : '')).replace(/[.,: ]+$/, '').trim(); return x.length <= 60 ? x : ''; };
  switch (r.cls) {
    case 'object': return [shortKeptBy(store, r), kind, when, line];
    case 'person': return [when, line, kind];
    case 'place': case 'monument': case 'holder': return [units[0] ?? '', units[units.length - 1] ?? '', kind, when, line];
    case 'event': return [when, units[0] ?? '', r.start ? date(r.start) : '', kind, line];
    case 'source': return [...(r.kind === 'web-page' ? [short(fact('publisher')), short(fact('author'))] : [short(fact('author')), short(fact('publisher'))]), r.start ? String(r.start.y) : '', fact('pages') ? `${fact('pages')} pages` : '', kind];
    case 'work': return [kind, r.start ? String(r.start.y) : '', when, line];
    default: return [kind, when, line];
  }
}

/** The address of a record in a register that many share, for the few that nothing else tells apart. */
function register(r: R): string {
  if (r.ext?.wikidata) return `Wikidata ${r.ext.wikidata}`;
  if (r.ext?.ia) return `Internet Archive ${r.ext.ia}`;
  if (r.ext?.geonames) return `GeoNames ${r.ext.geonames}`;
  return r.slug;
}

/** Which parts a mark takes: each alone, then two, then three. */
const PICKS: number[][] = [];
for (const size of [1, 2, 3]) {
  const add = (from: number, taken: number[]): void => {
    if (taken.length === size) { PICKS.push(taken); return; }
    for (let i = from; i < 5; i++) add(i + 1, [...taken, i]);
  };
  add(0, []);
}

const cache = new WeakMap<Store, Map<string, string>>();

function marks(store: Store): Map<string, string> {
  const hit = cache.get(store);
  if (hit) return hit;
  const out = new Map<string, string>();
  const groups = new Map<string, R[]>();
  for (const [cls, c] of Object.entries(store.schema.classes)) {
    if (!c.page) continue;
    for (const r of store.byClass.get(cls) ?? []) {
      const key = r.label.toLowerCase();
      const g = groups.get(key);
      if (g) g.push(r); else groups.set(key, [r]);
    }
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    // One record of the first rank among others keeps the bare name: Cairo is the city.
    const first = group.filter((r) => r.imp === 1 && r.cls !== 'object');
    let open = first.length === 1 ? group.filter((r) => r !== first[0]) : group;
    const used = new Set<string>();
    const say = new Map(open.map((r) => [r, partsOf(store, r)]));
    // One word on its own first, then two, then three: the shortest mark that no other record of the name has.
    for (const pick of PICKS) {
      if (!open.length) break;
      const said = new Map(open.map((r) => {
        const p = pick.map((i) => say.get(r)![i] ?? '');
        return [r, p.every(Boolean) ? [...new Set(p)].join(', ') : ''];
      }));
      const count = new Map<string, number>();
      for (const s of said.values()) count.set(s.toLowerCase(), (count.get(s.toLowerCase()) ?? 0) + 1);
      open = open.filter((r) => {
        const s = said.get(r)!;
        if (!s || count.get(s.toLowerCase())! > 1 || used.has(s.toLowerCase())) return true;
        used.add(s.toLowerCase());
        out.set(r.id, s);
        return false;
      });
    }
    for (const r of open) out.set(r.id, [...say.get(r)!.filter(Boolean).slice(0, 1), register(r)].join(', '));
  }
  cache.set(store, out);
  return out;
}

/** What stands after the name of a record that shares its name with another: "The Met 26.7.1394". Else empty. */
export function markOf(store: Store, r: R): string {
  return marks(store).get(r.id) ?? '';
}

/** The name of a record for a title: "Amulet, Penn Museum 29-81-166". The bare name where it is the only one. */
export function fullName(store: Store, r: R): string {
  const m = markOf(store, r);
  return m ? `${r.label}, ${m}` : r.label;
}

/** The name of a record for a citation: an object always gives its museum and its number. */
export function citedName(store: Store, r: R): string {
  const kept = museumNumber(r) ? shortKeptBy(store, r) : '';
  return kept ? `${r.label}, ${kept}` : fullName(store, r);
}
