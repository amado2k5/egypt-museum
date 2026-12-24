// The Neo4j projection: the shape of a row, the Free-tier order and its cut, and what is left out.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CLASS_ORDER, HUB_PREDICATES, LOAD_LIMIT, NOT_LOADED, REL_GROUPS, classLabel, nodeOf, predicateOrder, project, relOf, relType, reportLines,
  revisionOf, schemaPredicates,
} from '../tools/graph/project.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';
import { CLASSES } from '../tools/ingest/lib/types.ts';
import { foldLabel } from '../workers/graph/src/fold.js';
import { PREDICATES, fixture } from './graph-fixture.ts';

const opts = { predicates: PREDICATES };
const rec = (id: string, kind: string, label: string, extra: Partial<Rec> = {}): Rec =>
  ({ id, kind, label, src: [{ id: 'source/x' }], prov: { by: 'test', v: 1 }, imp: 3, ...extra });

test('a node has the listed properties, a class label and a short hash', () => {
  const node = nodeOf(rec('place/reedtown', 'city', 'Reedtown', { geo: [26.2, 32.8], start: { y: -2600, p: 'circa' }, end: { y: 640 }, own: 'im', imp: 2, desc: 'not projected' }));
  assert.equal(node.label, 'Place');
  assert.deepEqual(Object.keys(node.props).sort(), ['cls', 'end', 'h', 'id', 'imp', 'key', 'kind', 'label', 'lat', 'lon', 'own', 'start']);
  assert.deepEqual({ ...node.props, h: '' }, { id: 'place/reedtown', cls: 'place', kind: 'city', label: 'Reedtown', key: 'reedtown', imp: 2, start: -2600, end: 640, lat: 26.2, lon: 32.8, own: 'im', h: '' });
  assert.match(node.props.h, /^[0-9a-f]{12}$/);
  // A property that the record does not have is absent, not null; importance falls back to 3.
  const bare = nodeOf({ id: 'topic/x', kind: 'term', label: 'X', src: [], prov: { by: 't', v: 1 } });
  assert.deepEqual(Object.keys(bare.props).sort(), ['cls', 'h', 'id', 'imp', 'key', 'kind', 'label']);
  assert.equal(bare.props.imp, 3);
});

test('the hash of a node changes when a projected property changes, and only then', () => {
  const base = rec('person/a', 'person', 'A', { start: { y: 10 } });
  const h = nodeOf(base).props.h;
  assert.equal(nodeOf({ ...base, desc: 'another sentence', names: [{ t: 'ا', lang: 'ar' }] }).props.h, h, 'a field that is not projected');
  for (const change of [{ label: 'B' }, { kind: 'ruler' }, { imp: 1 as const }, { start: { y: 11 } }, { end: { y: 12 } }, { geo: [1, 2] as [number, number] }, { own: 'im' }]) {
    assert.notEqual(nodeOf({ ...base, ...change }).props.h, h, JSON.stringify(change));
  }
});

test('a relationship carries from, to and role, and its key names its ends, type and hash', () => {
  const r = relOf('person/a', 'ruler_of', 'state/s', { from: -1880, to: -1850, role: ' regent ', s: 0, by: 'date', ordinal: '2' });
  assert.equal(r.type, 'RULER_OF');
  assert.deepEqual(r.props, { h: r.props.h, from: -1880, to: -1850, role: 'regent' });
  assert.equal(r.key, `person/a|RULER_OF|state/s|${r.props.h}`);
  assert.deepEqual(Object.keys(relOf('person/a', 'child_of', 'person/b', undefined).props), ['h']);
  assert.notEqual(relOf('person/a', 'ruler_of', 'state/s', { from: -1880 }).props.h, r.props.h);
  assert.equal(relOf('person/a', 'ruler_of', 'state/s', { to: -1850, from: -1880, role: 'regent' }).props.h, r.props.h, 'the order of the qualifiers does not matter');
});

test('a label or a type that could change a statement is refused', () => {
  assert.equal(classLabel('person'), 'Person');
  assert.equal(relType('located_in'), 'LOCATED_IN');
  for (const bad of ['', 'Person', 'per son', 'a:b', 'x`y']) assert.throws(() => classLabel(bad), bad);
  for (const bad of ['', 'LOCATED_IN', 'located in', 'a|b', 'x]-(y)', '1st']) assert.throws(() => relType(bad), bad);
  assert.throws(() => project([rec('person/a', 'person', 'A', { rel: [['knows', 'person/b']] }), rec('person/b', 'person', 'B')], opts), /not in schema\/predicates\.json/);
});

test('the label is folded for the search: lower case, no diacritics, signs as single spaces', () => {
  assert.equal(foldLabel('Ḥor-Aḥa the Elder'), 'hor aha the elder');
  assert.equal(foldLabel('Al-ʿAzīz  (the Scribe)'), 'al aziz the scribe');
  assert.equal(foldLabel("Sa'd Zaghlūl"), 'sad zaghlul');
  assert.equal(foldLabel('  Ramesses II '), 'ramesses ii');
  assert.equal(foldLabel('مسجد'), 'مسجد');
  assert.equal(foldLabel(undefined), '');
  assert.equal(nodeOf(rec('person/h', 'person', 'Ḥor-Aḥa')).props.key, 'hor aha');
});

test('media, sign and source records are not loaded, and edges to them are counted as left out', () => {
  const p = project(fixture(), opts);
  assert.deepEqual(p.report.left.classNotLoaded, { media: 1, sign: 1, source: 1 });
  assert.ok(p.nodes.every((n) => !(NOT_LOADED as readonly string[]).includes(n.props.cls)));
  assert.deepEqual(p.report.left.relEndNotLoaded, { INSCRIBED_WITH: 1 });
  assert.equal(p.report.records, fixture().length);
  assert.equal(p.report.nodes, fixture().length - 3);
  assert.equal(p.nodes.length, p.report.nodes);
  assert.equal(Object.values(p.report.nodesByClass).reduce((a, b) => a + b, 0), p.report.nodes);
  assert.equal(Object.values(p.report.relsByType).reduce((a, b) => a + b, 0), p.report.rels);
});

test('the output is sorted and does not depend on the order of the input', () => {
  const a = project(fixture(), opts);
  const b = project(fixture().reverse(), opts);
  assert.deepEqual(a, b);
  assert.deepEqual(a.nodes.map((n) => n.id), a.nodes.map((n) => n.id).sort());
  assert.deepEqual(a.rels.map((r) => r.key), a.rels.map((r) => r.key).sort());
  assert.match(a.rev, /^[0-9a-f]{16}$/);
  assert.equal(a.rev, revisionOf(a.nodes, a.rels));
  // The revision is a hash of the rows: one changed label changes it.
  const changed = fixture().map((r) => (r.id === 'person/meret' ? { ...r, label: 'Meret the Younger' } : r));
  assert.notEqual(project(changed, opts).rev, a.rev);
});

test('two terms of one office are two relationships; an edge written twice is one', () => {
  const p = project(fixture(), opts);
  const offices = p.rels.filter((r) => r.type === 'HELD_OFFICE');
  assert.equal(offices.length, 2);
  assert.notEqual(offices[0].props.h, offices[1].props.h);
  const twice = fixture().map((r) => (r.id === 'person/meret' ? { ...r, rel: [...(r.rel ?? []), ['spouse_of', 'person/hor-aha'] as [string, string]] } : r));
  const q = project(twice, opts);
  assert.equal(q.report.left.relRepeated, 1);
  assert.equal(q.rels.length, p.rels.length);
});

test('nodes are cut in the order of the plan: importance, named classes, placed objects, cities, other objects, villages', () => {
  // The steps of the fixture: importance 1 and 2 (10 records); the named classes (6); the stela, which has a
  // findspot (1); the district, the city and the village where the stela was made (3); the bead (1); the other
  // village (1).
  assert.equal(project(fixture(), opts).nodes.length, 22);
  const ids = (max: number) => new Set(project(fixture(), { ...opts, maxNodes: max }).nodes.map((n) => n.id));
  // Importance 1 comes before importance 2 inside the first step.
  assert.deepEqual([...ids(5)].sort(), ['period/first-age', 'period/second-age', 'period/third-age', 'person/hor-aha', 'reach/upper-river']);
  const kept10 = ids(10);
  for (const id of ['holder/reed-museum', 'person/meret', 'person/sened', 'place/reed-governorate', 'state/house-of-reeds']) assert.ok(kept10.has(id), id);
  assert.ok(!kept10.has('person/teti-ankh'), 'importance 3 comes after importance 1 and 2');
  // The second step takes people first, then monuments, then the other classes.
  const kept12 = ids(12);
  assert.ok(kept12.has('person/al-aziz-scribe') && kept12.has('person/teti-ankh') && !kept12.has('monument/reed-necropolis'));
  // The object with a findspot comes before any place of importance 3, and before the object without one.
  const kept17 = ids(17);
  assert.ok(kept17.has('object/stela-of-sened') && !kept17.has('place/reed-district') && !kept17.has('object/loose-bead'));
  // Cities and districts, and the village that a findspot edge names, come before the other objects.
  const kept20 = ids(20);
  assert.ok(kept20.has('place/reed-district') && kept20.has('place/reedtown') && kept20.has('place/kom-al-ahmar-east'));
  assert.ok(!kept20.has('object/loose-bead') && !kept20.has('place/kom-al-ahmar-west'));
  // Villages are last.
  const kept21 = ids(21);
  assert.ok(kept21.has('object/loose-bead') && !kept21.has('place/kom-al-ahmar-west'));
  assert.equal(ids(0).size, 0);
});

test('the report says what the node limit left out, by class and by step', () => {
  const p = project(fixture(), { ...opts, maxNodes: 17 });
  assert.equal(p.report.nodes, 17);
  assert.deepEqual(p.report.left.nodeLimit, { object: 1, place: 4 });
  assert.deepEqual(p.report.left.nodeLimitByStep, { 'cities and districts': 3, 'the remaining objects': 1, villages: 1 });
  assert.deepEqual(p.report.limits, { nodes: 17, rels: LOAD_LIMIT.rels });
  // Relationships are loaded between loaded nodes only.
  const loaded = new Set(p.nodes.map((n) => n.id));
  assert.ok(p.rels.every((r) => loaded.has(r.a) && loaded.has(r.b)));
  assert.deepEqual(p.report.left.relEndNotLoaded, { INSCRIBED_WITH: 1, LOCATED_IN: 2, MADE_IN: 1 });
  const lines = reportLines(p).join('\n');
  assert.match(lines, /left out, over the node limit: 5 \(object 1, place 4\)/);
  assert.match(lines, /left out, class not loaded: 3 \(media 1, sign 1, source 1\)/);
});

test('relationships are cut in the order of the plan, and the chapter edges go first', () => {
  const full = project(fixture(), opts);
  const types = (max: number) => project(fixture(), { ...opts, maxRels: max }).report.relsByType;
  // Rule and succession: 2 ruler_of, 2 successor_of, 2 follows, 2 held_office = 8.
  assert.deepEqual(types(8), { FOLLOWS: 2, HELD_OFFICE: 2, RULER_OF: 2, SUCCESSOR_OF: 2 });
  // Then family: 3 child_of, 1 spouse_of.
  assert.deepEqual(types(12), { CHILD_OF: 3, FOLLOWS: 2, HELD_OFFICE: 2, RULER_OF: 2, SPOUSE_OF: 1, SUCCESSOR_OF: 2 });
  // Then found at and held by (3), then built and commissioned (1), then located in (6 and 1 part_of).
  assert.deepEqual(Object.keys(types(15)).filter((t) => ['FOUND_AT', 'HELD_BY', 'MADE_IN'].includes(t)).length, 3);
  assert.equal(types(16).COMMISSIONED_BY, 1);
  assert.equal(types(16).LOCATED_IN, undefined);
  assert.equal(types(23).LOCATED_IN, 6);
  assert.equal(types(23).PART_OF, 1);
  // The chapter edges are the very last: with room for all but eight, only they are left out.
  const cut = project(fixture(), { ...opts, maxRels: full.rels.length - 8 });
  assert.deepEqual(cut.report.left.relLimit, { IN_PERIOD: 8 });
  assert.equal(cut.rels.length, full.rels.length - 8);
  assert.equal(project(fixture(), { ...opts, maxRels: full.rels.length - 9 }).report.left.relLimit.ON_REACH, 1);
});

test('the order of predicates holds every predicate of the schema once, the hub predicates last', () => {
  const schema = schemaPredicates();
  const ordered = predicateOrder(schema);
  assert.deepEqual([...ordered].sort(), [...schema].sort());
  assert.equal(new Set(ordered).size, ordered.length);
  assert.deepEqual(ordered.slice(-2), [...HUB_PREDICATES]);
  assert.deepEqual(ordered.slice(0, 3), ['ruler_of', 'successor_of', 'follows']);
  // Every predicate that the plan names is a predicate of the schema.
  for (const g of REL_GROUPS) for (const predicate of g.predicates) assert.ok(schema.includes(predicate), predicate);
  // Every class is either in the class order, cut by its own step, or never loaded.
  for (const cls of CLASSES) {
    assert.ok((CLASS_ORDER as readonly string[]).includes(cls) || ['object', 'place'].includes(cls) || (NOT_LOADED as readonly string[]).includes(cls), cls);
  }
});

test('an edge to a former id goes to the record that carries the alias', () => {
  const p = project([
    rec('person/new-name', 'person', 'New', { aliases: ['person/old-name'] }),
    rec('person/child', 'person', 'Child', { rel: [['child_of', 'person/old-name'], ['child_of', 'person/nobody']] }),
  ], opts);
  assert.deepEqual(p.rels.map((r) => [r.a, r.type, r.b]), [['person/child', 'CHILD_OF', 'person/new-name']]);
  assert.deepEqual(p.report.left.relEndNotLoaded, { CHILD_OF: 1 });
});
