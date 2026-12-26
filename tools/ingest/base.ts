// The records that come from the schema files: the thirty chapters, the eleven reaches, the sources and the
// holders. Run it first; every other ingest tool points to these records.
//
//   node tools/ingest/base.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAPTERS, chapterPrecision, yearText } from './lib/chronology.ts';
import { writeShards } from './lib/jsonl.ts';
import { classOf } from './lib/types.ts';
import { ROOT } from './lib/paths.ts';
import type { Rec, Src } from './lib/types.ts';

const read = (name: string) => JSON.parse(readFileSync(join(ROOT, 'schema', name), 'utf8'));
const PROV = { by: 'ingest/base', v: 1 };

// The chapters of the Ribbon.
const periods: Rec[] = CHAPTERS.map((c, i) => {
  const src: Src[] = [];
  if (c.src.periodo) {
    src.push({ id: 'source/uee-chronology', note: 'Period dates' });
    src.push({ id: 'source/periodo', loc: c.src.periodo, url: `http://n2t.net/ark:/99152/${c.src.periodo}` });
  }
  if (c.src.wikidata) src.push({ id: 'source/wikidata', loc: c.src.wikidata, url: `https://www.wikidata.org/wiki/${c.src.wikidata}` });
  const rec: Rec = {
    id: c.id, kind: 'chapter', label: c.label, desc: c.long,
    start: { y: c.start, p: c.start < -3000 ? 'millennium' : chapterPrecision(c.start) },
    ...(c.end !== null ? { end: { y: c.end, p: chapterPrecision(c.end) } } : {}),
    rel: i > 0 ? [['follows', CHAPTERS[i - 1].id, { s: 0 }]] : [],
    facts: [
      { k: 'years', v: `${c.start < -100000 ? 'about 700,000 years ago' : yearText(c.start)} to ${c.end === null ? 'the present' : yearText(c.end)}`, s: 0 },
      ...(c.src.note ? [{ k: 'note', v: c.src.note, s: 0 }] : []),
    ],
    ...(c.src.periodo ? { ext: { periodo: c.src.periodo } } : {}),
    x: { n: c.n, hue: c.hue, ...(c.dynasties ? { dynasties: c.dynasties } : {}) },
    src, prov: PROV, imp: 1,
  };
  return rec;
});

// The reaches of the River.
const reaches: Rec[] = read('reaches.json').reaches.map((r: any) => ({
  id: r.id, kind: 'reach', label: r.label, desc: r.note,
  x: { order: r.order, short: r.short, governorates: r.governorates },
  src: [{ id: 'source/open-admin-data', note: 'The governorates of each reach; the grouping into reaches is the museum\'s own.' }],
  prov: PROV, imp: 1,
}) satisfies Rec);

// The sources.
const sources: Rec[] = read('sources.json').sources.map((s: any) => ({
  id: s.id, kind: s.kind, label: s.label, desc: s.desc, lic: s.lic, page: s.url,
  facts: [...(s.facts ?? []).map(([k, v]: [string, string | number]) => ({ k, v })), { k: 'publisher', v: s.publisher }],
  // The exact licence, as the source states it, where the museum has read it (schema/sources.json, "terms").
  ...(s.terms ? { x: { terms: s.terms } } : {}),
  src: [{ id: s.id, url: s.url }], prov: PROV, imp: 2,
}) satisfies Rec);

// The holders.
const holders: Rec[] = read('holders.json').holders.map((h: any) => ({
  id: h.id, kind: 'museum', label: h.label, desc: `${h.city}, ${h.country}`, page: h.url,
  ...(h.geo ? { geo: h.geo as [number, number] } : {}),
  facts: [{ k: 'city', v: h.city }, { k: 'country', v: h.country }],
  ext: { wikidata: h.wikidata },
  src: [{ id: h.source }], prov: PROV, imp: 2,
}) satisfies Rec);

// Records whose source is a book of the library (schema/book-records.json).
const books = new Map<string, Rec[]>();
for (const r of read('book-records.json').records as Omit<Rec, 'prov'>[]) {
  const cls = classOf(r.id);
  books.set(cls, [...(books.get(cls) ?? []), { ...r, prov: PROV }]);
}
for (const [cls, recs] of books) console.log(`${cls} from books ${writeShards(cls, 'books', recs)}`);

console.log(`periods ${writeShards('period', 'schema', periods)}, reaches ${writeShards('reach', 'schema', reaches)}, ` +
  `sources ${writeShards('source', 'schema', sources)}, holders ${writeShards('holder', 'schema', holders)}`);
