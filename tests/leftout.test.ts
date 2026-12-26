// Tests of the rules that keep a stored Wikidata entity or leave it out (tools/ingest/lib/leftout.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { reasonOut, substance, typesFile, readOutList, verdict, type KeepRules } from '../tools/ingest/lib/leftout.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import { classify, wdLabels, type WdEntity } from '../tools/ingest/lib/wd.ts';

// The ids of these tests are invented: they have the shape of an id and name nothing.
const TYPES: Record<string, { cls: string; kind: string } | 'skip'> = {
  Q90000001: { cls: 'person', kind: 'person' },
  Q90000002: { cls: 'event', kind: 'war' },
  Q90000003: { cls: 'monument', kind: 'mosque' },
  Q90000004: { cls: 'place', kind: 'lake' },
  Q90000005: 'skip',
};
const rules = (over: Partial<KeepRules> = {}): KeepRules => ({
  classify: (e) => {
    const types = (e.c.P31 ?? []) as string[];
    if (types.some((t) => TYPES[t] === 'skip')) return 'skip';
    const t = types.find((x) => TYPES[x]);
    return t ? TYPES[t] as { cls: string; kind: string } : null;
  },
  out: new Map(),
  thin: new Set(['mosque']),
  asked: new Set(),
  keep: new Set(),
  personDesc: /\bconvicted\b/i,
  personOccupation: /\bassassin\b/i,
  eventDesc: /\bmassacre\b/i,
  labelOf: (q) => ({ Q90000010: 'assassin', Q90000011: 'writer' } as Record<string, string>)[q],
  sensitive: ['P463'],
  blockedRefs: new Set(['Q90000020']),
  ...over,
});
const entity = (type: string | undefined, over: Partial<WdEntity> = {}): WdEntity =>
  ({ q: 'Q90000100', en: 'A name', sl: { en: 'A name' }, nsl: 12, ...over, c: { ...(type ? { P31: [type] } : {}), ...(over.c ?? {}) } });

test('a type decides first: not in the table, or left out on purpose', () => {
  assert.deepEqual(verdict(entity('Q90000099'), rules()), { keep: false, why: 'type not in the table', reason: 'skip: no mapped type' });
  assert.deepEqual(verdict(entity(undefined), rules()), { keep: false, why: 'type not in the table', reason: 'skip: no mapped type' });
  assert.deepEqual(verdict(entity('Q90000005'), rules()), { keep: false, why: 'type left out on purpose', reason: 'skip: type left out on purpose' });
  // A type that is left out wins over a type that is mapped.
  assert.equal(verdict(entity(undefined, { c: { P31: ['Q90000002', 'Q90000005'] } }), rules()).keep, false);
  assert.deepEqual(verdict(entity('Q90000002'), rules()), { keep: true, cls: 'event', kind: 'war' });
});

test('an entity that the table names is left out, whatever its type; a place is left to the places tool', () => {
  const r = rules({ out: new Map([['Q90000100', 'a war on another continent']]) });
  const v = verdict(entity('Q90000002'), r);
  assert.equal(v.keep, false);
  assert.equal(!v.keep && v.why, 'type left out on purpose');
  assert.deepEqual(verdict(entity('Q90000004'), r), { keep: true, cls: 'place', kind: 'lake' });
});

test('no English label, a thin kind, a person with no article, the caution and the hard block', () => {
  const why = (e: WdEntity, r = rules()) => { const v = verdict(e, r); return v.keep ? 'kept' : `${v.why}: ${v.reason}`; };
  assert.equal(why(entity('Q90000002', { en: undefined })), 'no English label: skip: no English label');
  assert.equal(why(entity('Q90000002', { en: 'Q123' })), 'no English label: skip: no English label');
  // A mosque that is a name and a point only; one with a picture is kept.
  assert.equal(why(entity('Q90000003', { sl: {} })), 'another reason: skip: thin mosque');
  assert.equal(why(entity('Q90000003', { sl: {}, c: { P18: ['x.jpg'] } })), 'kept');
  assert.equal(substance(entity('Q90000003', { sl: {} })), false);
  // A person needs an article or an office.
  assert.equal(why(entity('Q90000001', { sl: {} })), 'another reason: skip: person with no article and no office');
  assert.equal(why(entity('Q90000001', { sl: {}, c: { P39: ['Q90000030'] } })), 'kept');
  // The museum's own caution, and the list that relaxes it.
  assert.equal(why(entity('Q90000001', { den: 'convicted of fraud' })), 'another reason: skip: caution (the description of a person)');
  assert.equal(why(entity('Q90000001', { c: { P106: ['Q90000010'] } })), 'another reason: skip: caution (the description of a person)');
  assert.equal(why(entity('Q90000001', { c: { P106: ['Q90000011'] } })), 'kept');
  assert.equal(why(entity('Q90000001', { den: 'convicted of fraud' }), rules({ keep: new Set(['Q90000100']) })), 'kept');
  assert.equal(why(entity('Q90000002', { den: 'a massacre of 1811' })), 'another reason: skip: caution (the description of an event)');
  // The hard block: an entity that points to a listed organisation. No list relaxes it.
  assert.equal(why(entity('Q90000002', { c: { P463: ['Q90000020'] } }), rules({ keep: new Set(['Q90000100']) })),
    'the content-safety block: skip: content-safety (linked to a listed organisation)');
});

test('an entity of the private list is left out, and an import without the list stops without naming an id', () => {
  const v = verdict(entity('Q90000002'), rules({ readOut: new Set(['Q90000100']) }));
  assert.deepEqual(v, { keep: false, why: 'the content-safety block', reason: 'skip: content-safety (read and left out)' });
  assert.equal(verdict(entity('Q90000002'), rules({ readOut: new Set(['Q9000010']) })).keep, true);
  assert.throws(() => readOutList('/no/such/file.json'), /does not run without it/);
});

test('the report names the later stops of an entity that the rules keep', () => {
  const never = () => false;
  assert.deepEqual(reasonOut(entity('Q90000099'), rules(), never), { why: 'type not in the table', reason: 'skip: no mapped type' });
  assert.deepEqual(reasonOut(entity('Q90000004'), rules(), never), { why: 'another reason', reason: 'a place (lake): the places tool made no record of it' });
  assert.deepEqual(reasonOut(entity('Q90000002'), rules(), never),
    { why: 'another reason', reason: 'the rules keep it as event/war, and no record has its Wikidata id' });
  assert.deepEqual(reasonOut(entity('Q90000002', { den: 'words of a listed name' }), rules(), (text) => text.includes('listed name')),
    { why: 'the content-safety block', reason: 'skip: content-safety (the words of the entity)' });
});

test('schema/wikidata-types.json: one row for a type, known classes and kinds, and the labels of the source', () => {
  const file = typesFile();
  const seen = new Set<string>();
  for (const row of [...file.map, ...file.skip]) {
    assert.match(row[0]!, /^Q\d+$/);
    assert.ok(!seen.has(row[0]!), `${row[0]} stands twice in the table`);
    seen.add(row[0]!);
  }
  const kinds = JSON.parse(readFileSync(join(ROOT, 'schema', 'kinds.json'), 'utf8')).kinds as Record<string, Record<string, unknown>>;
  for (const row of file.map) assert.ok(kinds[row[2]!]?.[row[3]!], `${row[0]} "${row[1]}": schema/kinds.json has no kind ${row[2]}/${row[3]}`);
  for (const row of file.named ?? []) assert.ok(kinds[row[2]!]?.[row[3]!], `${row[0]} "${row[1]}": schema/kinds.json has no kind ${row[2]}/${row[3]}`);
  const named = new Set<string>();
  for (const row of [...(file.named ?? []), ...(file.out ?? []), ...(file.same ?? [])]) {
    assert.ok(!named.has(row[0]!), `${row[0]} stands twice in the named lists`);
    named.add(row[0]!);
  }
  for (const row of [...(file.named ?? []), ...(file.out ?? []), ...(file.same ?? [])]) {
    assert.match(row[0]!, /^Q\d+$/);
    assert.ok(row[1] && row[row.length - 1], `${row[0]} needs its label and its reason`);
  }
  // The labels of the types are those of the harvest, where the harvest holds the type.
  let labels: ReturnType<typeof wdLabels>;
  try { labels = wdLabels(); } catch { return; }
  const wrong = [...file.map, ...file.skip].filter((row) => labels.get(row[0]!)?.en !== undefined && labels.get(row[0]!)!.en !== row[1]);
  assert.deepEqual(wrong.map((row) => `${row[0]} "${row[1]}" is "${labels.get(row[0]!)!.en}" in the harvest`), []);
});

test('"archaeological site" gives way to the type that says what stands there', () => {
  const e = (...types: string[]) => ({ q: 'Q90000100', en: 'A name', sl: {}, nsl: 1, c: { P31: types } }) as WdEntity;
  assert.deepEqual(classify(e('Q839954', 'Q381885')), { cls: 'monument', kind: 'tomb' });
  assert.deepEqual(classify(e('Q839954')), { cls: 'monument', kind: 'archaeological-site' });
  // A numbered tomb with no article stays: the source calls it an archaeological site.
  const r = rules({ classify, thin: new Set(['tomb']) });
  assert.equal(verdict(e('Q839954', 'Q381885'), r).keep, true);
  assert.equal(verdict(e('Q381885'), r).keep, false);
});
