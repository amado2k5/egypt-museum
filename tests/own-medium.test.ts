// The museum does not lead to what a party or a movement writes about itself (tools/ingest/lib/values.ts, ownMedium).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allRecords } from '../tools/ingest/lib/jsonl.ts';
import { ownMedium } from '../tools/ingest/lib/values.ts';

test('a party and a movement have no website here; a ministry, a university and a church have one', () => {
  assert.equal(ownMedium('group', 'political-party'), true);
  assert.equal(ownMedium('group', 'movement'), true);
  for (const kind of ['government-body', 'university', 'religious-community', 'company']) assert.equal(ownMedium('group', kind), false, kind);
});

test('no record of a party or a movement holds the address of its site', () => {
  for (const r of allRecords(['group'])) {
    if (!ownMedium('group', r.kind)) continue;
    assert.ok(!(r.facts ?? []).some((f) => f.k === 'website'), r.id);
  }
});
