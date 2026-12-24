// Two checks of the words in the records (decision D260).
// `values`: every occupation, office and title of a person stands on the list of values that were read (schema/values.json), and an
// office that is a link leads to a record of an office. A nail disease was once the office of King Menkaure.
// `rawtext`: no mark of a wiki, no word that a program writes for "nothing", no "BC" in a label, a description or a fact.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { plainFact, rawMarks } from '../ingest/lib/house-style.ts';
import { VALUE_KINDS, valueProblems, valuesFile } from '../ingest/lib/values.ts';
import type { Rec } from '../ingest/lib/types.ts';
import { ROOT, type Check, type Problem } from './lib.ts';

const DATA = join(ROOT, 'data');
/** The kinds of a topic that a person can hold. */
const HELD = new Set(['office', 'title', 'term']);

function* records(classes?: string[]): Generator<{ file: string; line: number; rec: Rec }> {
  if (!existsSync(DATA)) return;
  for (const cls of readdirSync(DATA).sort()) {
    if (classes && !classes.includes(cls)) continue;
    for (const f of readdirSync(join(DATA, cls)).sort()) {
      if (!f.endsWith('.jsonl')) continue;
      let line = 0;
      for (const text of readFileSync(join(DATA, cls, f), 'utf8').split('\n')) {
        line++;
        if (text) yield { file: `data/${cls}/${f}`, line, rec: JSON.parse(text) as Rec };
      }
    }
  }
}

export const valuesCheck: Check = {
  name: 'values',
  about: 'every occupation, office and title is on the list of values that were read',
  run() {
    const problems: Problem[] = [];
    const values = valuesFile();
    const known = new Map(VALUE_KINDS.map((k) => [k, new Set(values[k].known)]));
    const kindOf = new Map<string, string>();
    for (const { rec } of records(['topic'])) kindOf.set(rec.id, rec.kind);
    for (const { file, line, rec } of records(['person'])) {
      for (const message of valueProblems(rec.facts ?? [], known)) problems.push({ file, line, message: `${rec.id}: ${message}` });
      for (const [p, to] of rec.rel ?? []) if (p === 'held_office' && !HELD.has(kindOf.get(to) ?? '')) problems.push({ file, line, message: `${rec.id}: held_office leads to ${to}, which is no office` });
    }
    return problems;
  },
};

/** What is raw in the texts of a record. Pure, for the test. */
export function rawProblems(rec: Pick<Rec, 'id' | 'label' | 'desc' | 'facts'>): string[] {
  const out: string[] = [];
  const printed = rec.id.startsWith('source/');
  for (const [k, v] of [['label', printed ? undefined : rec.label], ['desc', rec.desc]] as const) if (v && rawMarks(v) !== v) out.push(`the ${k} has raw marks: ${v.slice(0, 80)}`);
  if (!printed) for (const f of rec.facts ?? []) {
    const plain = plainFact(f);
    if (!plain) out.push(`the fact "${f.k}" says nothing: ${String(f.v)}`);
    else if (plain.v !== f.v) out.push(`the fact "${f.k}" is raw: ${String(f.v).slice(0, 80)}`);
  }
  return out;
}

export const rawCheck: Check = {
  name: 'rawtext',
  about: 'no wiki mark, no "nan" or "to be done", and one way to write the eras',
  run() {
    const problems: Problem[] = [];
    for (const { file, line, rec } of records()) for (const message of rawProblems(rec)) problems.push({ file, line, message: `${rec.id}: ${message}` });
    return problems;
  },
};
