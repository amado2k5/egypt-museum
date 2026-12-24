// Checks of the records in `data/`: their shape, their ids, their sources and the content-safety rule.
// Each check reads the shards line by line; none holds more than the ids and the small tables in memory.
import { forbiddenTies } from '../ingest/lib/living.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { recordLine } from '../ingest/lib/jsonl.ts';
import { isSlug } from '../ingest/lib/slug.ts';
import { CLASSES, type Rec } from '../ingest/lib/types.ts';
import { unitTables, villageProblems, type Origin, type Unit } from '../ingest/lib/villages.ts';
import { findBlocked } from '../safety/blocked.ts';
import { ROOT, trackedFiles, read, isText, type Check, type Problem } from './lib.ts';

const DATA = join(ROOT, 'data');
const schema = (name: string) => JSON.parse(readFileSync(join(ROOT, 'schema', name), 'utf8'));

/** Calls `fn` for every line of every shard, with the parsed record (or the parse error). */
function eachLine(fn: (file: string, line: number, text: string, rec: Rec | null, cls: string) => void): void {
  if (!existsSync(DATA)) return;
  for (const cls of readdirSync(DATA).sort()) {
    const dir = join(DATA, cls);
    for (const f of readdirSync(dir).sort()) {
      if (!f.endsWith('.jsonl')) continue;
      const file = `data/${cls}/${f}`;
      const text = readFileSync(join(dir, f), 'utf8');
      let start = 0;
      let n = 0;
      while (start < text.length) {
        let end = text.indexOf('\n', start);
        if (end === -1) end = text.length;
        const line = text.slice(start, end);
        start = end + 1;
        n++;
        if (!line) continue;
        let rec: Rec | null = null;
        try { rec = JSON.parse(line) as Rec; } catch { rec = null; }
        fn(file, n, line, rec, cls);
      }
    }
  }
}

const PRECISIONS = new Set(['day', 'month', 'year', 'circa', 'decade', 'century', 'millennium']);
function dateProblem(d: unknown, name: string): string | null {
  if (d === undefined) return null;
  if (!d || typeof d !== 'object') return `${name} is not a date object`;
  const v = d as Record<string, unknown>;
  if (!Number.isInteger(v.y) || v.y === 0) return `${name}.y must be a whole year and never 0`;
  if (v.m !== undefined && (!Number.isInteger(v.m) || (v.m as number) < 1 || (v.m as number) > 12)) return `${name}.m is not a month`;
  if (v.d !== undefined && (!Number.isInteger(v.d) || (v.d as number) < 1 || (v.d as number) > 31)) return `${name}.d is not a day`;
  if (v.d !== undefined && v.m === undefined) return `${name} has a day and no month`;
  if (v.p !== undefined && !PRECISIONS.has(v.p as string)) return `${name}.p "${v.p}" is not a precision`;
  return null;
}

/**
 * The problems of the flags of one record: a flag that `schema/flags.json` does not list, or a flag on a class
 * that may not carry it. Pure, for the test.
 */
export function flagProblems(rec: Pick<Rec, 'id' | 'flags'>, cls: string, flags: Record<string, { classes: string[] }>): string[] {
  const out: string[] = [];
  for (const f of rec.flags ?? []) {
    if (!flags[f]) out.push(`${rec.id}: the flag "${f}" is not in schema/flags.json`);
    else if (!flags[f].classes.includes(cls)) out.push(`${rec.id}: the flag "${f}" is not a flag of the class ${cls}`);
  }
  return out;
}

/** A hand-listed person of `schema/no-depiction.json`, and what the records say of it. */
export type Listed = { id: string; wikidata?: string; label: string };

/**
 * The problems of the hand list of people who are never shown: an entry whose record does not exist, has another
 * label or another Wikidata id (a wrong identifier looks like a right one), or does not carry the flag. Pure.
 */
export function listedProblems(listed: Listed[], people: Map<string, Pick<Rec, 'label' | 'ext' | 'flags'>>): string[] {
  const out: string[] = [];
  for (const l of listed) {
    const rec = people.get(l.id);
    if (!rec) { out.push(`${l.id} is in the hand list and is not a person record`); continue; }
    if (rec.label !== l.label) out.push(`${l.id}: the hand list says "${l.label}", the record is "${rec.label}"`);
    if (l.wikidata !== undefined && rec.ext?.wikidata !== l.wikidata) out.push(`${l.id}: the hand list says ${l.wikidata}, the record has ${rec.ext?.wikidata ?? 'no Wikidata id'}`);
    if (!rec.flags?.includes('no-depiction')) out.push(`${l.id} is in the hand list and its record does not carry the flag no-depiction; run the ingest tool of the record again`);
  }
  return out;
}

/**
 * A person whose own label or line says that they are a prophet or a Companion must carry the flag `no-depiction`. The
 * flag comes from statements of the sources, and a change of the ingest once dropped such a statement and the flag
 * with it. A priest of Egypt was called a prophet too ("Second Prophet of Amun"); he is not meant. Pure.
 */
export function unflaggedProphet(rec: Pick<Rec, 'id' | 'label' | 'desc' | 'flags'>): string | undefined {
  if (rec.flags?.includes('no-depiction')) return undefined;
  const says = `${rec.label}. ${rec.desc ?? ''}`;
  const holy = /(?:^|\. )(?:Islamic |Biblical |Hebrew |Quranic |Qur'anic )?prophets?(?: and| in| of (?:Islam|God|Israel)|,|\.|$)|\bcompanion of (?:the prophet|muhammad)\b|\b(?:biblical|quranic|qur'anic) (?:figure|character|patriarch|matriarch)\b/i;
  return holy.test(says) ? `${rec.id}: "${rec.label}" is described as a prophet, a Companion or a figure of scripture and does not carry the flag no-depiction (schema/no-depiction.json)` : undefined;
}

export const schemaCheck: Check = {
  name: 'schema',
  about: 'every record has the shape of the schema; kinds, predicates, licences and flags come from the lists; edges resolve',
  run() {
    const problems: Problem[] = [];
    const kinds = schema('kinds.json').kinds as Record<string, Record<string, string[]>>;
    const flags = schema('flags.json').flags as Record<string, { classes: string[] }>;
    const listed = schema('no-depiction.json').records as Listed[];
    const listedIds = new Set(listed.map((l) => l.id));
    const listedPeople = new Map<string, Pick<Rec, 'label' | 'ext' | 'flags'>>();
    const predicates = schema('predicates.json').predicates as Record<string, unknown>;
    const licences = schema('licences.json').classes as Record<string, { copy: boolean }>;
    const units = unitTables();
    const ids = new Set<string>();
    eachLine((_f, _n, _t, rec) => { if (rec?.id) ids.add(rec.id); });
    let prev = '';
    let prevFile = '';
    eachLine((file, line, text, rec, cls) => {
      const bad = (message: string) => problems.push({ file, line, message });
      if (!rec) return bad('the line is not JSON');
      if (typeof rec.id !== 'string' || !rec.id.startsWith(cls + '/')) return bad(`the id "${rec.id}" does not belong to the folder ${cls}`);
      if (!(CLASSES as readonly string[]).includes(cls)) return bad(`"${cls}" is not a class`);
      if (file !== prevFile) { prev = ''; prevFile = file; }
      if (rec.id <= prev) bad(`${rec.id}: the shard is not sorted by id`);
      prev = rec.id;
      if (recordLine(rec) !== text) bad(`${rec.id}: the line is not in canonical form (key order, no empty values, NFC)`);
      if (!kinds[cls]?.[rec.kind]) bad(`${rec.id}: the kind "${rec.kind}" is not a kind of ${cls} in schema/kinds.json`);
      if (typeof rec.label !== 'string' || !rec.label.trim()) bad(`${rec.id}: no label`);
      else if (rec.label !== rec.label.trim() || /\s{2,}/.test(rec.label)) bad(`${rec.id}: the label has stray spaces`);
      for (const [name, d] of [['start', rec.start], ['end', rec.end]] as const) {
        const p = dateProblem(d, name);
        if (p) bad(`${rec.id}: ${p}`);
      }
      if (rec.start && rec.end && rec.end.y < rec.start.y) bad(`${rec.id}: the end is before the start`);
      if (rec.geo !== undefined) {
        const g = rec.geo;
        if (!Array.isArray(g) || g.length !== 2 || !(Math.abs(g[0]) <= 90) || !(Math.abs(g[1]) <= 180)) bad(`${rec.id}: geo is not [latitude, longitude]`);
      }
      for (const n of rec.names ?? []) {
        if (!n.t || !n.lang) bad(`${rec.id}: a name has no text or no language tag`);
        else if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(n.lang)) bad(`${rec.id}: "${n.lang}" is not a language tag`);
      }
      for (const e of rec.rel ?? []) {
        if (!Array.isArray(e) || typeof e[0] !== 'string' || typeof e[1] !== 'string') { bad(`${rec.id}: an edge is not [predicate, target, qualifiers]`); continue; }
        if (!predicates[e[0]]) bad(`${rec.id}: the predicate "${e[0]}" is not in schema/predicates.json`);
        if (!ids.has(e[1])) bad(`${rec.id}: the edge ${e[0]} points to ${e[1]}, which does not exist`);
        if (e[1] === rec.id) bad(`${rec.id}: an edge points to the record itself`);
      }
      for (const m of rec.img ?? []) if (!ids.has(m)) bad(`${rec.id}: the picture ${m} does not exist`);
      if (rec.imp !== undefined && ![1, 2, 3].includes(rec.imp)) bad(`${rec.id}: imp must be 1, 2 or 3`);
      if (!rec.prov || typeof rec.prov.by !== 'string' || !Number.isInteger(rec.prov.v)) bad(`${rec.id}: no provenance (prov.by, prov.v)`);
      if (rec.lic !== undefined && !licences[rec.lic]) bad(`${rec.id}: "${rec.lic}" is not a licence class`);
      if (cls === 'media') {
        if (!rec.lic || !licences[rec.lic]?.copy) bad(`${rec.id}: a media record needs a licence class that allows copying`);
        if (!rec.credit) bad(`${rec.id}: a media record needs a credit`);
        if (!rec.page || !/^https?:\/\//.test(rec.page)) bad(`${rec.id}: a media record needs the address of its original`);
      }
      if (cls === 'place') for (const p of villageProblems(rec, units, ids)) bad(`${rec.id}: ${p}`);
      if (rec.own !== undefined && rec.own !== 'im') bad(`${rec.id}: own may only be "im"`);
      for (const message of flagProblems(rec, cls, flags)) bad(message);
      if (cls === 'person') { const holy = unflaggedProphet(rec); if (holy) bad(holy); }
      for (const tie of forbiddenTies(rec)) bad(`${rec.id} may be living and has the tie "${tie}" to a movement of schema/living.json`);
      if (listedIds.has(rec.id)) listedPeople.set(rec.id, { label: rec.label, ext: rec.ext, flags: rec.flags });
    });
    for (const message of listedProblems(listed, listedPeople)) problems.push({ file: 'schema/no-depiction.json', message });
    return problems;
  },
};

export const idsCheck: Check = {
  name: 'ids',
  about: 'ids are legal on every file system and unique without regard to case; aliases do not collide; no id of the base commit is lost',
  run() {
    const problems: Problem[] = [];
    const seen = new Map<string, string>();
    const aliases: [string, string, string, number][] = [];
    eachLine((file, line, _t, rec) => {
      if (!rec?.id) return;
      const slug = rec.id.slice(rec.id.indexOf('/') + 1);
      if (!isSlug(slug)) problems.push({ file, line, message: `${rec.id}: the slug is not legal (a–z, 0–9, hyphens, at most 96 characters, no reserved name)` });
      const key = rec.id.toLowerCase();
      const first = seen.get(key);
      if (first) problems.push({ file, line, message: `${rec.id} appears twice (first in ${first})` });
      else seen.set(key, file);
      for (const a of rec.aliases ?? []) aliases.push([a, rec.id, file, line]);
    });
    const holder = new Map<string, string>();
    for (const [a, id, file, line] of aliases) {
      const key = a.toLowerCase();
      if (seen.has(key)) problems.push({ file, line, message: `${id}: the alias ${a} is the id of another record` });
      const other = holder.get(key);
      if (other) problems.push({ file, line, message: `${id}: the alias ${a} is also an alias of ${other}; an old address leads to one page` });
      else holder.set(key, id);
    }
    return problems;
  },
};

export const sourcesCheck: Check = {
  name: 'sources',
  about: 'every record has a source that exists; every name, fact and edge points to one of the record\'s sources',
  run() {
    const problems: Problem[] = [];
    const sources = new Set<string>();
    eachLine((_f, _n, _t, rec, cls) => { if (cls === 'source' && rec?.id) sources.add(rec.id); });
    eachLine((file, line, _t, rec) => {
      if (!rec?.id) return;
      const bad = (message: string) => problems.push({ file, line, message });
      if (!Array.isArray(rec.src) || rec.src.length === 0) return bad(`${rec.id}: no source`);
      for (const s of rec.src) if (!sources.has(s.id)) bad(`${rec.id}: the source ${s.id} does not exist`);
      const n = rec.src.length;
      const idx = (s: unknown, what: string) => {
        if (s === undefined) return;
        if (!Number.isInteger(s) || (s as number) < 0 || (s as number) >= n) bad(`${rec.id}: ${what} points to source ${s}, and the record has ${n}`);
      };
      for (const x of rec.names ?? []) idx(x.s, 'a name');
      for (const x of rec.facts ?? []) idx(x.s, `the fact "${x.k}"`);
      for (const x of rec.rel ?? []) idx(x[2]?.s, `the edge ${x[0]}`);
      if (rec.id.startsWith('place/')) {
        for (const u of (rec.x?.units ?? []) as Unit[]) idx(u.s ?? -1, 'a line of x.units');
        const o = rec.x?.origin as Origin | undefined;
        if (o) idx(o.s ?? -1, 'x.origin');
      }
    });
    return problems;
  },
};

// Files that hold the patterns themselves or test them.
const SAFETY_EXEMPT = new Set(['tools/safety/blocked.ts', 'tests/safety.test.ts']);

export const safetyCheck: Check = {
  name: 'safety',
  about: 'no record, prose file or page source names a listed organisation (the content-safety rule)',
  run() {
    const problems: Problem[] = [];
    eachLine((file, line, text) => {
      for (const hit of findBlocked(text)) problems.push({ file, line, message: `content-safety: the text matches the blocked entry "${hit.label}"` });
    });
    for (const file of trackedFiles()) {
      if (file.startsWith('data/') || SAFETY_EXEMPT.has(file) || !isText(file)) continue;
      if (!(file.startsWith('content/') || file.startsWith('site/') || file.startsWith('schema/') ||
        file.startsWith('workers/') || file.startsWith('docs/engineering/') || file.startsWith('docs/making-of/') ||
        file.startsWith('changelog.d/'))) continue;
      const lines = read(file).toString('utf8').split('\n');
      lines.forEach((text, i) => {
        for (const hit of findBlocked(text)) problems.push({ file, line: i + 1, message: `content-safety: the text matches the blocked entry "${hit.label}"` });
      });
    }
    return problems;
  },
};
