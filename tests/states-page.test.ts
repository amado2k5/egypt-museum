// The states of /time/states/ and the list of the neighbours (schema/state-neighbours.json, decision D264).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { load } from '../site/lib/store.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';

const rows = (JSON.parse(readFileSync(join(ROOT, 'schema', 'state-neighbours.json'), 'utf8')) as { neighbours: [string, string][] }).neighbours;

test('every neighbour is a record of a state, with the label of the record', () => {
  const store = load();
  for (const [id, label] of rows) assert.equal(store.byId.get(id)?.label, label, id);
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
});

test('the states page has no war and no policy, and has the Egypt of today', () => {
  const states = load().byClass.get('state') ?? [];
  assert.ok(states.some((r) => r.id === 'state/arab-republic-of-egypt'));
  for (const r of states) assert.doesNotMatch(r.label, /\b(?:war|policies|prelude|battle|campaign|revolt)\b/i, r.id);
});
