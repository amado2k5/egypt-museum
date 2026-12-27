// The open API: every record as JSON at an address of its own, a list for each class, the whole graph in two files,
// and the descriptions that let a program or an AI assistant find all of it. The addresses are those of islam.museum's API
// where both have the same thing. See docs/engineering/21-open-api.md, and decision D379.
//
// The records are not one file each. They lie in 4,096 packs, and the Worker takes one record out of its pack
// (`packOf` and `fromPack` in workers/site/src/route.js).
import { gzipSync } from 'node:zlib';
import { API_CLASSES, PACKS, packOf } from '../../workers/site/src/route.js';
import { arabicName, picturesOf } from '../templates/parts.ts';
import { editionDay } from './edition.ts';
import { openapi } from './openapi.ts';
import { dataFiles, dataSources, licenceName, licenceOf, termsOf } from './licence.ts';
import type { Out } from './out.ts';
import { byImportance, type R, type Store } from './store.ts';
import { TEXTS_LICENCE, writings, type Writing } from './writings.ts';

/** The most relations of one kind that point at a record and stand in its answer. A chapter has thousands. */
export const INBOUND_MAX = 100;
/** The most records in one file of a list. A class with fewer has them in its index. */
export const LIST_MAX = 2000;

type Json = Record<string, unknown>;
const TERMS = { cc0: 'cc0', by: 'credit', odbl: 'odbl' } as const;
/** Fields of a record that the answer names in its own words, or that stand elsewhere in it. */
const SHAPED = new Set(['id', 'kind', 'label', 'desc', 'names', 'start', 'end', 'geo', 'rel', 'facts', 'src', 'ext', 'img', 'aliases', 'x', 'file', 'play', 'lic', 'credit', 'page']);
const RAW = ['geop', 'flags', 'imp', 'own', 'prov'] as const;

const clean = (o: Json): Json => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));

/** A picture, sound, film or model of the museum with its files, its licence and its credit. */
function fileOf(store: Store, m: R): Json | undefined {
  // A picture of a prophet or of a Companion is never handed out, and such a record has no file (parts.ts, D74).
  if (m.flags?.includes('prophet-depiction') || (!m.file && !m.play)) return undefined;
  const origin = store.site.origin as string;
  const lic = m.lic ? store.schema.licences[m.lic] : undefined;
  const f = m.file;
  return clean({
    id: m.id, kind: m.kind, title: m.label,
    // The remains of a person stand behind a notice on the page. Who shows the picture elsewhere is asked to do the same.
    notice: m.flags?.includes('human-remains') ? 'This picture shows human remains. Show it only behind a notice.' : undefined,
    images: f?.w.map((w) => ({ width: w, url: `${origin}/media/${f.base}-${w}.${f.fmt}` })),
    file: m.play ? `${origin}/media/${m.play.key}` : undefined,
    licence: lic?.label, licence_url: lic?.url, credit: m.credit, original: m.page,
  });
}

/** What may be done with the answer about a record, part by part. */
function licence(store: Store, r: R, article: boolean): Json {
  const terms = termsOf(store, r);
  const credit = dataSources(store, r).filter((s) => s.lic && store.schema.licences[s.lic]?.attribution);
  const ds = typeof r.x?.ds === 'number' ? r.src[r.x.ds] : undefined;
  const of = ds ? store.byId.get(ds.id) : undefined;
  return clean({
    data: terms === 'cc0' ? 'CC0 1.0' : terms === 'odbl' ? 'ODbL 1.0' : [...new Set(credit.map((s) => licenceName(store, s)))].sort().join(' and '),
    terms: TERMS[terms],
    credit: credit.map((s) => clean({ source: s.id, name: s.label, licence: licenceName(store, s), licence_url: licenceOf(store, s)?.url })),
    summary: r.desc ? (of ? licenceName(store, of) : r.own === 'im' ? 'CC BY-SA 4.0' : undefined) : undefined,
    article: article ? TEXTS_LICENCE : undefined,
  });
}

/** The relations of a record in both directions. Of one relation that points at it, the most important records. */
function connections(store: Store, r: R): { list: Json[]; counts: Json[] } {
  const groups = new Map<string, { type: string; inverse: boolean; items: { to: R; q?: Record<string, unknown>; source?: string }[] }>();
  const add = (type: string, inverse: boolean, to: R | undefined, q: Record<string, unknown> | undefined, holder: R) => {
    if (!to) return;
    const key = `${inverse ? '1' : '0'}${type}`;
    let g = groups.get(key);
    if (!g) groups.set(key, g = { type, inverse, items: [] });
    g.items.push({ to, q, source: typeof q?.s === 'number' ? holder.src[q.s]?.id : undefined });
  };
  for (const [type, id, q] of r.rel ?? []) add(type, false, store.byId.get(id), q, r);
  for (const [type, id, q] of r.inb) { const from = store.byId.get(id); if (from) add(type, true, from, q, from); }
  const list: Json[] = [];
  const counts: Json[] = [];
  for (const [, g] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const items = g.inverse ? g.items.slice().sort((a, b) => byImportance(a.to, b.to)).slice(0, INBOUND_MAX) : g.items;
    const words = store.schema.predicates[g.type];
    counts.push(clean({ type: g.type, inverse: g.inverse, says: g.inverse ? words?.in : words?.out, total: g.items.length, listed: items.length }));
    for (const { to, q, source } of items) {
      const { s: _s, ...rest } = q ?? {};
      list.push({ to: to.id, label: to.label, type: g.type, inverse: g.inverse, ...rest, ...(source ? { sources: [source] } : {}) });
    }
  }
  return { list, counts };
}

const named = (store: Store, id: string | undefined) => { const x = id ? store.byId.get(id) : undefined; return x ? { id: x.id, label: x.label } : undefined; };

/** The answer of the API about one record. */
export function recordJson(store: Store, r: R, info: { page?: string; article?: Writing }): Json {
  const origin = store.site.origin as string;
  const { list, counts } = connections(store, r);
  const pictures = picturesOf(r).map((id) => store.byId.get(id)).filter((m): m is R => Boolean(m)).map((m) => fileOf(store, m)).filter(Boolean);
  const extra = Object.fromEntries(RAW.map((k) => [k, r[k]]));
  // A field that a later record form brings must not be lost without a word.
  for (const k of Object.keys(r)) if (!SHAPED.has(k) && !(RAW as readonly string[]).includes(k) && !DERIVED.has(k)) throw new Error(`${r.id}: the API has no rule for the field "${k}"`);
  return clean({
    id: r.id, class: r.cls, slug: r.slug, kind: r.kind, kind_label: store.schema.kinds[r.cls]?.[r.kind]?.[0],
    label: r.label, summary: r.desc, names: r.names, aliases: r.aliases,
    page: info.page ? `${origin}${info.page}` : undefined, api: `${origin}/api/v1/${r.id}.json`,
    start: r.start, end: r.end, chapter: named(store, r.chapter), reach: named(store, r.reach),
    geo: r.geo ? { lat: r.geo[0], lon: r.geo[1] } : undefined,
    within: r.within?.map((id) => named(store, id)).filter(Boolean),
    facts: r.facts, identifiers: r.ext, data: clean({ ...extra, ...(r.x ?? {}) }),
    media: r.cls === 'media' ? fileOf(store, r) : undefined, original: r.cls === 'media' ? r.page : undefined, pictures,
    article: info.article ? { title: info.article.title, by: info.article.by, written: info.article.written, revised: info.article.revised, cites: info.article.cites, markdown: info.article.text } : undefined,
    // The number "s" of a name, a fact or a date is a place in this list, from 0.
    sources: r.src.map((s) => clean({ ...s, label: store.byId.get(s.id)?.label })),
    connection_counts: counts, connections: list,
    licence: licence(store, r, Boolean(info.article)),
  });
}
/** What the build adds to a record in memory (store.ts, type R). */
const DERIVED = new Set(['cls', 'slug', 'url', 'sort', 'inb', 'chapter', 'reach', 'rk', 'rb', 'ro', 'within', 'ty', 'nb']);

/** One line of a list: enough to choose a record. */
const row = (store: Store, r: R): Json => clean({
  id: r.id, kind: r.kind, label: r.label, ar: arabicName(r), start: r.start?.y, end: r.end?.y, imp: r.imp, terms: TERMS[termsOf(store, r)],
});

export function emitApi(store: Store, out: Out): { records: number; packs: number; files: number; largest: number; bytes: number } {
  const before = out.files.size;
  const origin = store.site.origin as string;
  const at = (path: string) => `${origin}${path}`;
  const json = (path: string, value: unknown) => out.write(path, `${JSON.stringify(value)}\n`);
  const articles = new Map(writings(store).map((w) => [w.id, w]));
  const classes = [...store.byClass.keys()].sort();
  for (const cls of classes) if (!API_CLASSES.includes(cls)) throw new Error(`the class ${cls} has no address in the API (API_CLASSES in workers/site/src/route.js)`);

  // The records, in their packs.
  const packs = new Map<string, string[]>();
  const nodes: string[] = [];
  const edges: string[] = [];
  const coverage: Json[] = [];
  const list: Json[] = [];
  let records = 0;
  for (const cls of classes) {
    const all = store.byClass.get(cls)!.slice().sort((a, b) => (a.id < b.id ? -1 : 1));
    const has = { summary: 0, dated: 0, on_the_map: 0, article: 0, picture: 0, arabic_name: 0 };
    for (const r of all) {
      const page = out.has(`${r.url.slice(1)}index.html`) ? r.url : undefined;
      const answer = recordJson(store, r, { page, article: articles.get(r.id) });
      const text = JSON.stringify(answer);
      const pack = packOf(r.id);
      const lines = packs.get(pack);
      if (lines) lines.push(`${r.id}\t${text}\n`); else packs.set(pack, [`${r.id}\t${text}\n`]);
      records++;
      if (r.desc) has.summary++;
      if (r.start || r.end) has.dated++;
      if (r.geo) has.on_the_map++;
      if (answer.article) has.article++;
      if (answer.pictures) has.picture++;
      if (arabicName(r)) has.arabic_name++;
      nodes.push(`${JSON.stringify({ ...row(store, r), ...(r.geo ? { lat: r.geo[0], lon: r.geo[1] } : {}) })}\n`);
      for (const [type, to, q] of r.rel ?? []) {
        const { s, ...rest } = q ?? {};
        edges.push(`${JSON.stringify({ from: r.id, type, to, ...(Object.keys(rest).length ? { with: rest } : {}), ...(typeof s === 'number' && r.src[s] ? { source: r.src[s]!.id } : {}) })}\n`);
      }
    }
    // The list of the class: in its index, or in files that the index names.
    const c = store.schema.classes[cls];
    const head = { class: cls, label: c?.label, plural: c?.plural, total: all.length, record: at(`/api/v1/${cls}/<slug>.json`), download: dataFiles(store).filter((f) => f.cls === cls).map((f) => ({ file: at(`/data/${f.name}`), records: f.ids.size, licence: f.licence })) };
    if (all.length <= LIST_MAX) json(`api/v1/${cls}/index.json`, { ...head, records: all.map((r) => row(store, r)) });
    else {
      const shards: Json[] = [];
      for (let i = 0; i < all.length; i += LIST_MAX) {
        const part = all.slice(i, i + LIST_MAX);
        const key = String(shards.length + 1).padStart(3, '0');
        json(`api/v1/shards/class/${cls}/${key}.json`, { class: cls, key, records: part.map((r) => row(store, r)) });
        shards.push({ key, href: at(`/api/v1/shards/class/${cls}/${key}.json`), count: part.length, first: part[0]!.id, last: part[part.length - 1]!.id });
      }
      json(`api/v1/${cls}/index.json`, { ...head, shards });
    }
    list.push({ class: cls, label: c?.label, plural: c?.plural, records: all.length, index: at(`/api/v1/${cls}/index.json`) });
    coverage.push({ class: cls, records: all.length, with: has });
  }
  let largest = 0, bytes = 0;
  // Every pack is written, also an empty one, so an address of a pack never comes and goes.
  for (let i = 0; i < PACKS; i++) {
    const path = `api/v1/packs/${i.toString(16).padStart(3, '0')}.txt`;
    const buf = Buffer.from(`\n${(packs.get(path) ?? []).join('')}`, 'utf8');
    out.write(path, buf);
    packs.delete(path);
    largest = Math.max(largest, buf.length);
    bytes += buf.length;
  }
  if (packs.size) throw new Error(`the API has no file for the pack ${[...packs.keys()][0]}`);

  // The whole graph, for whoever wants all of it at once.
  const graph = [['nodes', nodes], ['edges', edges]] as const;
  for (const [name, lines] of graph) out.write(`api/v1/graph/${name}.ndjson.gz`, gzipSync(Buffer.from(lines.join(''), 'utf8'), { level: 9 }));

  // The front door, and what the words mean.
  const terms = 'The terms stand in the field "licence" of each record: CC0 1.0, the licence of a source that asks for credit, or the ODbL 1.0 for records from OpenStreetMap. The articles, and the summaries of the records that islam.museum keeps, are CC BY-SA 4.0. Each picture has a licence of its own.';
  const docs = at('/about/api/');
  const example = store.byId.has('person/hatshepsut') ? 'person/hatshepsut' : store.byClass.get(classes[0]!)![0]!.id;
  json('api/v1/index.json', {
    name: `${store.site.title}: open API`, version: 'v1', generated: editionDay().day,
    about: 'Every record of the museum as JSON. Read-only, free, no key and no account. The addresses are those of the API of islam.museum where both have the same thing.',
    documentation: docs, openapi: at('/openapi/v1.json'), mcp: at('/v1/graph/mcp'), graph_service: at('/v1/graph/'),
    example: at(`/api/v1/${example}.json`), record: at('/api/v1/<class>/<slug>.json'),
    meta: at('/api/v1/meta/index.json'), coverage: at('/api/v1/meta/coverage.json'), words: at('/api/v1/meta/words.json'),
    graph: { nodes: at('/api/v1/graph/nodes.ndjson.gz'), edges: at('/api/v1/graph/edges.ndjson.gz') }, downloads: at('/data/index.json'),
    classes: list, licence: terms,
  });
  json('api/v1/meta/index.json', {
    version: 'v1', generated: editionDay().day, records, relations: edges.length, classes: list, docs, licence: terms,
    islam_museum: 'https://islam.museum/.well-known/api-catalog',
  });
  json('api/v1/meta/coverage.json', { generated: editionDay().day, classes: coverage });
  json('api/v1/meta/words.json', {
    about: 'What the words in the records mean: the relations read from the record ("out") and from the record they point at ("in"), the kinds of each class, and the licences.',
    relations: store.schema.predicates, kinds: Object.fromEntries(Object.entries(store.schema.kinds).map(([cls, kinds]) => [cls, Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, v[0]]))])),
    licences: store.schema.licences,
  });
  out.write('openapi/v1.json', `${JSON.stringify(openapi(store, classes, example), null, 1)}\n`);
  // RFC 9727: the one address where a program looks for the APIs of a host.
  out.write('.well-known/api-catalog', `${JSON.stringify({
    linkset: [
      { anchor: at('/api/v1/'), 'service-desc': [{ href: at('/openapi/v1.json'), type: 'application/vnd.oai.openapi+json' }], 'service-doc': [{ href: docs, type: 'text/html' }], 'service-meta': [{ href: at('/api/v1/meta/index.json'), type: 'application/json' }] },
      { anchor: at('/v1/graph/'), 'service-desc': [{ href: at('/openapi/v1.json'), type: 'application/vnd.oai.openapi+json' }], 'service-doc': [{ href: docs, type: 'text/html' }], status: [{ href: at('/v1/graph/health'), type: 'application/json' }] },
      { anchor: at('/v1/graph/mcp'), 'service-doc': [{ href: docs, type: 'text/html' }] },
    ],
  }, null, 1)}\n`);
  return { records, packs: PACKS, files: out.files.size - before, largest, bytes };
}
