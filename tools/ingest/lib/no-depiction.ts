// Who is never shown: the marks that give a person record the flag `no-depiction`.
//
// The rule is islam.museum's: no figurative depiction of a prophet or of a Companion of the Prophet Muhammad,
// historical art included. A person record with the flag gets no picture from any tool, and no page shows a
// picture as the picture of that person. The marks are data, in `schema/no-depiction.json`: the marks of
// islam.museum's own records, statements of Wikidata, and a short list of records named by hand.
// The functions here are pure; `loadMarks` reads the schema file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixesFile } from './fixes.ts';
import { ROOT } from './paths.ts';

export const NO_DEPICTION = 'no-depiction';

export type Marks = {
  im: {
    roles: string[]; story_roles: string[]; tags: string[]; member_of: string[];
    relations_to_the_prophet: { target: string; types: string[] };
    themes_without_a_role: string[];
  };
  wikidata: { p: string; v: string; label: string }[];
  records: { id: string; wikidata?: string; label: string; why: string }[];
};

export function loadMarks(): Marks {
  return JSON.parse(readFileSync(join(ROOT, 'schema', 'no-depiction.json'), 'utf8')) as Marks;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/**
 * The marks of an islam.museum person record that give the flag, in words, for the list that a person reviews.
 * islam.museum marks a Companion with the role `companion`, with a story role, or with membership of the roll
 * of the Companions; a prophet with the role `prophet` or the story role `prophet-figure`; the household of the
 * Prophet with a story role, a tag or a relation to him. The theme `prophets` alone marks two kinds of record:
 * a figure of the stories of the prophets (no role of its own: Maryam, the wife of Pharaoh), and a later scholar
 * who wrote about the prophets (roles: scholar, historian). Only the first kind gets the flag.
 */
export function imMarks(im: Record<string, unknown>, marks: Marks): string[] {
  const m = marks.im;
  const out: string[] = [];
  const roles = strings(im.roles);
  for (const r of roles) if (m.roles.includes(r)) out.push(`role ${r}`);
  for (const s of Array.isArray(im.story_roles) ? im.story_roles : []) {
    const role = (s as { role?: unknown } | null)?.role;
    if (typeof role === 'string' && m.story_roles.includes(role)) out.push(`story role ${role}`);
  }
  for (const t of strings(im.tags)) if (m.tags.includes(t)) out.push(`tag ${t}`);
  for (const x of Array.isArray(im.relations) ? im.relations : []) {
    const rel = x as { type?: unknown; target?: unknown } | null;
    if (typeof rel?.type !== 'string' || typeof rel.target !== 'string') continue;
    if (rel.type === 'member_of' && m.member_of.includes(rel.target)) out.push(`member of ${rel.target}`);
    if (rel.target === m.relations_to_the_prophet.target && m.relations_to_the_prophet.types.includes(rel.type)) {
      out.push(`${rel.type} ${rel.target}`);
    }
  }
  // A role that is itself one of the marks is not "a role of its own".
  const ownRoles = roles.filter((r) => !m.roles.includes(r));
  for (const t of strings(im.themes)) {
    if (m.themes_without_a_role.includes(t) && !ownRoles.length) out.push(`theme ${t}, and no role of a later person`);
  }
  return [...new Set(out)];
}

/** The plain values of a property of a compact Wikidata entity (an item with qualifiers is `{v, q}`). */
function values(c: Record<string, unknown[]>, p: string): unknown[] {
  return (c[p] ?? []).map((x) => (x && typeof x === 'object' && !Array.isArray(x) && 'v' in (x as object) ? (x as { v: unknown }).v : x));
}

/**
 * The statements of a Wikidata entity that give the flag, in words. Every rank counts: a doubt is for the flag. A statement
 * that the museum does not print (schema/record-fixes.json, `leftOut`) counts too: "occupation: prophet of Islam" is no
 * occupation in a list, and it still forbids a picture.
 */
export function wdMarks(e: { q?: string; c: Record<string, unknown[]> }, marks: Marks, leftOut: string[][] = fixesFile().leftOut): string[] {
  const out: string[] = [];
  for (const s of marks.wikidata) {
    if (values(e.c, s.p).includes(s.v) || leftOut.some((row) => row[0] === e.q && row[2] === s.p && row[3] === s.v)) out.push(`Wikidata ${s.p} ${s.v} (${s.label})`);
  }
  return out;
}

/** The reason of the hand list for a record, by its id or by its Wikidata id. */
export function listedMark(id: string, wikidata: string | undefined, marks: Marks): string[] {
  const hit = marks.records.find((r) => r.id === id || (wikidata !== undefined && r.wikidata === wikidata));
  return hit ? [`named by hand: ${hit.why}`] : [];
}

/**
 * The statements of the list whose label is not the label that the harvest gives to the value. A wrong
 * identifier looks exactly like a right one (lesson `identifiers-from-tools`), so a tool stops on any difference.
 */
export function labelProblems(marks: Marks, labelOf: (q: string) => string | undefined): string[] {
  const out: string[] = [];
  for (const s of marks.wikidata) {
    const got = labelOf(s.v);
    if (got !== s.label) out.push(`${s.v} is "${got ?? '(no label)'}" in the harvest; schema/no-depiction.json says "${s.label}"`);
  }
  return out;
}

/** True for a record that carries the flag. */
export function neverShown(rec: { flags?: string[] }): boolean {
  return Boolean(rec.flags?.includes(NO_DEPICTION));
}
