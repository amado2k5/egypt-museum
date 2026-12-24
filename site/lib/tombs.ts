// The name of a tomb that a record knows by its number only. "KV11" says nothing to a visitor; "KV11, tomb of
// Ramesses III" does (decision D293). The owner comes from the records and from nowhere else: another name of the
// tomb, its line, the findspot that a museum gives for an object out of it, or a person who was buried in it. A tomb
// whose owner no record names keeps its bare number.
import type { R } from './store.ts';

/** "KV11", "TT 71", "MMA 60", "Tomb C.7": a number of an excavation and no other word. */
const NUMBER = /^(?:Tomb )?[A-Z]{1,3}[ .]?[A-Z]?\d+[A-Za-z]?(?:[-. ]\d+)?$/;
/** The rest of a line after the owner. */
const REST = /,.*$|\s*\(.*$|\s+(?:in|at|near|with|chancellor|during)\s.*$|\s+[A-Z]{2,3} ?\d+$/;
/** A name that names nobody. */
const NOBODY = /\b(?:unnamed|unknown|unwnown|anonymous|unidentified|uninscribed)\b/i;

const letters = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/rameses|ramesses|ramses/g, 'ramses');

/** The owner in "Tomb of Queen Tyti QV52" or "Ancient Egyptian tomb for Thutmose III". */
export function ownerIn(text: string): string {
  const m = /^(?:the )?(?:unfinished )?(?:ancient egyptian |theban )?tomb (?:[A-Z]{2,3} ?\d+ )?(?:of|for|built for) (?:the (?=pharaoh|prince|architect))?(?:pharaoh )?(.+)$/i.exec(text.trim());
  const who = m?.[1].replace(REST, '').trim() ?? '';
  return who && !NOBODY.test(who) && /^(?:the |queen |prince |princess)?\p{Lu}/u.test(who) ? who : '';
}

const numberKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** What the sources write beside the number of a tomb: "Valley of the Kings, Tomb of Haremhab (KV 57)" gives KV57 and Haremhab. */
export function ownersBeside(text: string): [number: string, owner: string][] {
  const out: [string, string][] = [];
  for (const m of text.matchAll(/\btomb of ([^(),;]+?) \(([^)]*)\)/gi)) {
    if (NOBODY.test(m[1])) continue;
    for (const x of m[2].split(/[,;/]/)) if (/^\s*[A-Z]{2,3} ?\d+\s*$/.test(x)) out.push([numberKey(x), m[1].trim()]);
  }
  return out;
}

type Said = Map<string, Map<string, { n: number; king?: string }>>;

/** The owners that the findspots of objects and the titles of pictures name, by the number of the tomb. */
export function ownersSaid(records: Iterable<R>, byId: Pick<Map<string, R>, 'get'>): Said {
  const said: Said = new Map();
  for (const r of records) {
    const text = r.cls === 'object' ? String(r.facts?.find((f) => f.k === 'place')?.v ?? r.desc ?? '') : r.label;
    if (!/tomb of/i.test(text)) continue;
    for (const [number, who] of ownersBeside(text)) {
      const of = said.get(number) ?? new Map<string, { n: number; king?: string }>();
      said.set(number, of);
      const x = of.get(who) ?? { n: 0 };
      of.set(who, x);
      x.n++;
      // The museum writes "Haremhab" and this museum "Horemheb": the reign of the object leads to the record of the king.
      const king = x.king ? undefined : byId.get(r.rel?.find((e) => e[0] === 'in_reign_of')?.[1] ?? '');
      if (king?.names?.some((n) => letters(n.t) === letters(who))) x.king = king.label;
    }
  }
  return said;
}

/** The words that stand after the number, or nothing: "tomb of Ramesses III", "burial place of Setnakhte and Twosret". */
export function tombOf(r: R, byId: Pick<Map<string, R>, 'get'>, said: Said = new Map()): string {
  if (!NUMBER.test(r.label)) return '';
  const buried = [...new Set(r.inb.filter((e) => e[0] === 'buried_in' && !e[2]?.cert).map((e) => e[1]))].map((id) => byId.get(id)).filter((x): x is R => x?.cls === 'person');
  const names = [r.ext?.enwiki, ...(r.names ?? []).filter((n) => n.lang === 'en').map((n) => n.t), r.desc].filter((x): x is string => typeof x === 'string');
  const own = names.map(ownerIn).find(Boolean);
  const beside = [...said.get(numberKey(r.label)) ?? []].sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1))[0];
  const owner = own ?? beside?.[0];
  if (owner) {
    const same = buried.find((p) => [p.label, ...(p.names ?? []).map((n) => n.t)].some((n) => letters(n) === letters(owner)));
    const king = own ? undefined : beside?.[1].king;
    return `tomb of ${same?.label ?? king ?? owner.replace(/\bRam(?:e?s)es\b/g, 'Ramesses').replace(/^Princess-(?=Queen )/, '').replace(/^(?:queen|princess|prince)\b/, (w) => w[0].toUpperCase() + w.slice(1)).replace('/', ' and ')}`;
  }
  // A hiding place of many has no owner.
  return buried.length && buried.length <= 2 ? `burial place of ${buried.map((p) => p.label).join(' and ')}` : '';
}

/** Gives each numbered tomb its owner, and puts KV2 before KV10. */
export function nameTombs(byClass: Pick<Map<string, R[]>, 'get'>, byId: Pick<Map<string, R>, 'get'>): number {
  const tombs = (byClass.get('monument') ?? []).filter((r) => NUMBER.test(r.label));
  if (!tombs.length) return 0;
  const said = ownersSaid([...byClass.get('object') ?? [], ...byClass.get('media') ?? []], byId);
  let n = 0;
  for (const r of tombs) {
    const owner = tombOf(r, byId, said);
    r.sort = r.sort.replace(/\d+/, (x) => x.padStart(4, '0'));
    if (owner) { r.label = `${r.label}, ${owner}`; n++; }
  }
  return n;
}
