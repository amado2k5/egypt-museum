// The records that may get pictures, with their image statement (P18) and their Commons category (P373): read by
// the picture linker (`tools/ingest/pictures.ts`) and by the tool that lists the lead pictures to harvest
// (`tools/ingest/lead-titles.ts`).
//
// A record of the Wikidata ingest carries the two statements in `x.p18` and `x.commonscat`. A record that names a
// Wikidata entity and carries neither (the records of islam.museum) gets them from the compact work file of the
// Wikidata ingest.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from './jsonl.ts';
import { DATA, WORK } from './paths.ts';
import { classOf, HAND_ONLY, LINK_CLASSES, type Target } from './pictures.ts';
import type { Rec } from './types.ts';
import { best, val, type WdEntity } from './wd.ts';

/** The records of one class, read line by line. `only` leaves out lines that do not hold the given text. */
export function* records(cls: string, prefix = '', only?: string[]): Generator<Rec> {
  const dir = join(DATA, cls);
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl') && x.startsWith(prefix)).sort()) {
    for (const text of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!text || (only && !only.some((o) => text.includes(o)))) continue;
      yield JSON.parse(text) as Rec;
    }
  }
}

/** A target with what the harvest order needs: how important the record is, and whether it has a picture of its own. */
export type TargetRec = Target & { imp: number; own: boolean };

/** Every record of the classes that has an image statement, a Commons category or a Wikidata entity, and those named in `also`. A record of a class that gets pictures only by hand counts only there. */
export function loadTargets(also: Set<string> = new Set()): TargetRec[] {
  const recs: Rec[] = [];
  const ask = new Set<string>();
  for (const cls of LINK_CLASSES) {
    if (HAND_ONLY.includes(cls)) {
      const named = [...also].filter((id) => classOf(id) === cls).map((id) => `"id":"${id}"`);
      if (named.length) for (const r of records(cls, '', named)) if (also.has(r.id)) recs.push({ ...r, ext: undefined, x: undefined });
      continue;
    }
    for (const r of records(cls, '', ['"p18"', '"commonscat"', '"wikidata"', ...[...also].map((id) => `"id":"${id}"`)])) {
      const q = r.ext?.wikidata;
      const own = typeof r.x?.p18 === 'string' || typeof r.x?.commonscat === 'string';
      if (!own && !q && !also.has(r.id)) continue;
      recs.push(r);
      // A person who is never shown is asked for too: every image statement of the entity is kept away.
      if (q && (!own || r.flags?.includes('no-depiction'))) ask.add(q);
    }
  }
  const entities = new Map<string, WdEntity>();
  const compact = join(WORK, 'wd', 'compact.jsonl');
  if (ask.size) {
    if (!existsSync(compact)) throw new Error(`${compact} is not there; run tools/ingest/wikidata-compact.ts first`);
    for (const e of readJsonl<WdEntity>(compact)) if (ask.has(e.q)) entities.set(e.q, e);
  }
  const strings = (xs: unknown[]): string[] => xs.map((x) => val<unknown>(x)).filter((v): v is string => typeof v === 'string' && v !== '');
  return recs.map((r) => {
    const e = r.ext?.wikidata ? entities.get(r.ext.wikidata) : undefined;
    const never = Boolean(r.flags?.includes('no-depiction'));
    const p18 = [
      ...(typeof r.x?.p18 === 'string' ? [r.x.p18] : []),
      // For a person who is never shown every statement counts, whatever its rank.
      ...(e ? strings(never ? e.c.P18 ?? [] : typeof r.x?.p18 === 'string' ? [] : best(e, 'P18')) : []),
    ];
    const cat = typeof r.x?.commonscat === 'string' ? r.x.commonscat : e ? strings(best(e, 'P373'))[0] : undefined;
    return {
      id: r.id, cls: classOf(r.id), label: r.label, flags: r.flags ?? [], p18: [...new Set(p18)], ...(cat ? { commonscat: cat } : {}),
      imp: typeof r.imp === 'number' ? r.imp : 3, own: Boolean(r.img?.length),
    };
  });
}
