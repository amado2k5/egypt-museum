import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { measureFacts } from '../tools/ingest/lib/measures.ts';

const say = (m: Parameters<typeof measureFacts>[0], cls: string) => measureFacts(m, cls).map((f) => `${f.k} ${f.v} ${f.u}`);

test('a measure keeps the unit that its source gives', () => {
  assert.deepEqual(say({ length: [30.79, 'Q11573'], area: [109.82, 'Q25343'] }, 'monument'), ['length 30.79 m', 'area 110 m²']);
  assert.deepEqual(say({ height: [5.2, 'Q174728'] }, 'object'), ['height 5.2 cm']);
  assert.deepEqual(say({ height: [183, 'Q174728'] }, 'person'), ['height 183 cm']);
  assert.deepEqual(say({ elevation: [550, 'Q3710'] }, 'monument'), ['elevation 168 m']);
  assert.deepEqual(say({ area: [1400, 'Q1399890'] }, 'place'), ['area 5.88 km²']);
  assert.deepEqual(say({ length: [6650, 'Q828224'] }, 'place'), ['length 6650 km']);
});

test('a size that cannot be true, or a unit that is not known, gives nothing', () => {
  assert.deepEqual(say({ height: [230, 'Q11573'] }, 'person'), []);
  assert.deepEqual(say({ height: [300, 'Q11573'] }, 'object'), []);
  assert.deepEqual(say({ length: [11, 'Q11570'], area: [11, 'Q11573'] }, 'monument'), []);
  assert.deepEqual(measureFacts(undefined, 'place'), []);
});

test('no record of the museum gives a thing a size that it cannot have', () => {
  const root = join(import.meta.dirname, '..', 'data');
  const bad: string[] = [];
  const MOST: Record<string, number> = { cm: 230, m: 60 };
  for (const cls of ['object', 'work', 'person', 'monument', 'holder']) {
    for (const f of readdirSync(join(root, cls)).filter((x) => x.endsWith('.jsonl'))) {
      for (const line of readFileSync(join(root, cls, f), 'utf8').split('\n')) {
        if (!line.includes('"u":')) continue;
        const r = JSON.parse(line) as { id: string; facts?: { k: string; v: number; u?: string }[] };
        for (const x of r.facts ?? []) {
          if (cls === 'object' || cls === 'work') { if (x.u === 'km' || x.u === 'km²' || ((x.k === 'height' || x.k === 'length') && x.u === 'm' && x.v > MOST.m)) bad.push(`${r.id} ${x.k} ${x.v} ${x.u}`); }
          else if (cls === 'person') { if (x.k === 'height' && (x.u !== 'cm' || x.v > MOST.cm || x.v < 120)) bad.push(`${r.id} ${x.k} ${x.v} ${x.u}`); }
          else if (x.k === 'area' && x.u === 'km²' && x.v > 60_000) bad.push(`${r.id} ${x.k} ${x.v} ${x.u}`);
        }
      }
    }
  }
  assert.deepEqual(bad, []);
});
