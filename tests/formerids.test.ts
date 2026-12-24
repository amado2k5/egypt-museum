import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formerIds, type OldRecord } from '../tools/ingest/lib/formerids.ts';
import { Registry } from '../tools/ingest/lib/registry.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const old = (rows: Record<string, Partial<OldRecord>>) => new Map(Object.entries(rows).map(([id, r]) => [id, { keys: [], aliases: [], ...r }]));

test('an id that is gone becomes an alias of the record of the same place', () => {
  const r = formerIds(
    old({ 'place/abij': { keys: ['oad:EG1'] }, 'place/abbij': { keys: ['geonames:7'], within: 'place/tanta' }, 'place/tanta': { keys: ['wikidata:Q1'] } }),
    new Set(['place/abij', 'place/tanta']),
    (k) => ({ 'geonames:7': 'place/abij', 'oad:EG1': 'place/abij', 'wikidata:Q1': 'place/tanta' })[k],
  );
  assert.deepEqual([...r.aliases], [['place/abij', ['place/abbij']]]);
  assert.deepEqual(r.former, [{ id: 'place/abbij', to: 'place/abij', how: 'same' }]);
});

test('an entry that is left out leads to its unit, or to the unit of that unit', () => {
  const r = formerIds(
    old({ 'place/73': { keys: ['osm:node/1'], within: 'place/zimam' }, 'place/zimam': { keys: ['oad:EG2'], within: 'place/sharqia' }, 'place/sharqia': { keys: ['wikidata:Q2'] } }),
    new Set(['place/sharqia']),
    (k) => (k === 'wikidata:Q2' ? 'place/sharqia' : undefined),
  );
  assert.deepEqual(r.aliases.get('place/sharqia'), ['place/73', 'place/zimam']);
  assert.ok(r.former.every((f) => f.how === 'unit'));
});

test('aliases are kept from run to run, and move with their record', () => {
  const heir = (k: string) => (k === 'oad:EG1' ? 'place/b' : undefined);
  const first = formerIds(old({ 'place/a': { keys: ['oad:EG1'], aliases: ['place/older'] }, 'place/b': { aliases: ['place/z'] } }), new Set(['place/b']), heir);
  assert.deepEqual(first.aliases.get('place/b'), ['place/a', 'place/older', 'place/z']);
  // The next run starts from what the first one wrote, and gives the same.
  const second = formerIds(old({ 'place/b': { aliases: first.aliases.get('place/b')! } }), new Set(['place/b']), heir);
  assert.deepEqual(second.aliases, first.aliases);
  assert.deepEqual(second.former, []);
});

test('no id is lost: one that leads nowhere stops the run, and an alias stays in its class', () => {
  assert.throws(() => formerIds(old({ 'place/a': { keys: ['oad:EG1'] } }), new Set(['place/b']), () => undefined), /place\/a/);
  assert.throws(() => formerIds(old({ 'place/a': { keys: ['oad:EG1'] } }), new Set(['monument/a']), () => 'monument/a'), /place\/a/);
});

test('the registry gives an id that is taken to no other record', () => {
  const r = new Registry();
  r.claim('place/tanta', ['wikidata:Q1']);
  r.claim('place/former');
  assert.equal(r.mint('place', ['former', 'former-gharbia'], ['geonames:9']), 'place/former-gharbia');
  assert.equal(r.mint('place', ['other'], ['wikidata:Q1']), 'place/tanta');
  assert.equal(r.mint('place', ['tanta'], ['geonames:10']), 'place/tanta-2');
});

test('a record that has its first id again does not keep it as a former one', () => {
  const r = formerIds(old({ 'place/b': { keys: ['oad:EG1'], aliases: ['place/a', 'place/older'] } }), new Set(['place/a']), (k) => (k === 'oad:EG1' ? 'place/a' : undefined));
  assert.deepEqual([...r.aliases], [['place/a', ['place/b', 'place/older']]]);
});

test('the heir of a joined record keeps its id when its own tool runs again', () => {
  // schema/record-fixes.json (former): monument/saqqara of the Wikidata tool leads to place/saqqara of the places tool.
  const recs = [
    { id: 'place/saqqara', label: 'Saqqara', ext: { geonames: '900' }, prov: { by: 'ingest/places', v: 1 } },
    { id: 'monument/saqqara', label: 'Saqqara', ext: { wikidata: 'Q90000001' }, prov: { by: 'ingest/wikidata', v: 1 } },
  ] as unknown as Rec[];
  const r = Registry.fromRecords(recs, (x) => x.prov.by === 'ingest/places', { remember: true });
  assert.equal(r.mint('place', ['saqqara', 'saqqara-giza'], ['geonames:900']), 'place/saqqara');
});
