// The guard of people who may be living (tools/ingest/lib/living.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allRecords, recordLine } from '../tools/ingest/lib/jsonl.ts';
import { forbiddenTies, guardLiving, lineOfWork, mayBeLiving, plainLine } from '../tools/ingest/lib/living.ts';

const wd = { prov: { by: 'ingest/wikidata' } };
const guarded = (r: Record<string, unknown>): Record<string, unknown> => { const c = structuredClone({ ...wd, ...r }); guardLiving(c); return c; };

test('who may be living: no death, and born in 1915 or later, or no year and nothing that speaks of an older time', () => {
  assert.equal(mayBeLiving({ id: 'person/a', start: { y: 1984 }, ...wd }), true);
  assert.equal(mayBeLiving({ id: 'person/a', start: { y: 1914 }, ...wd }), false);
  assert.equal(mayBeLiving({ id: 'person/a', start: { y: 1984 }, end: { y: 2020 }, ...wd }), false);
  assert.equal(mayBeLiving({ id: 'person/a', desc: 'Egyptian actress', ...wd }), true);
  assert.equal(mayBeLiving({ id: 'person/a', desc: 'Ancient Egyptian vizier', ...wd }), false);
  assert.equal(mayBeLiving({ id: 'person/a', desc: 'Roman commander and writer (AD23/24–79)', ...wd }), false);
  assert.equal(mayBeLiving({ id: 'person/a', desc: 'poet', rel: [['in_period', 'period/ptolemaic', { s: 0 }]], ...wd }), false);
  assert.equal(mayBeLiving({ id: 'person/a', start: { y: 1984 }, prov: { by: 'ingest/islam-museum' } }), false);
});

test('a line with a word that nobody has read is not printed; the work of the person takes its place', () => {
  const fact = (v: string) => ({ k: 'occupation', v, s: 0 });
  assert.equal(guarded({ id: 'person/a', start: { y: 1984 }, desc: 'Egyptian actress' }).desc, 'Egyptian actress');
  assert.equal(guarded({ id: 'person/a', start: { y: 1984 }, desc: 'Assassin', facts: [fact('association football player')] }).desc, 'Association football player');
  assert.equal(guarded({ id: 'person/a', start: { y: 1984 }, desc: 'Egyptian qwertyist', facts: [fact('actor'), fact('singer'), fact('poet'), fact('writer')] }).desc, 'Actor, singer and poet');
  assert.equal('desc' in guarded({ id: 'person/a', start: { y: 1984 }, desc: 'Terror suspect' }), false);
  // The same words about a person of the past stay: history names them.
  assert.equal(guarded({ id: 'person/a', start: { y: 1840 }, end: { y: 1881 }, desc: 'Assassin' }).desc, 'Assassin');
});

test('an occupation that nobody has read is not written, nor a tie to a movement that can be a charge', () => {
  const r = guarded({ id: 'person/a', start: { y: 1984 }, facts: [{ k: 'occupation', v: 'spy' }, { k: 'occupation', v: 'actor' }, { k: 'sport', v: 'chess' }],
    rel: [['member_of', 'group/muslim-brotherhood', { s: 0 }], ['member_of', 'group/al-ahly-sc', { s: 0 }]] });
  assert.deepEqual((r.facts as { v: string }[]).map((f) => f.v), ['actor', 'chess']);
  assert.deepEqual((r.rel as string[][]).map((x) => x[1]), ['group/al-ahly-sc']);
});

test('neither the words of a fact nor a party nor the head of a movement carries the tie, and an office of the state stays', () => {
  const r = { id: 'person/a', start: { y: 1984 }, facts: [{ k: 'member of', v: 'April 6 Youth Movement' }, { k: 'member of', v: 'Writers Union of Egypt' }],
    rel: [['member_of', 'group/freedom-and-justice-party', { s: 0 }], ['held_office', 'topic/general-guide-of-the-muslim-brotherhood', { s: 0 }],
      ['held_office', 'topic/minister-of-information', { s: 0, from: 2012 }]] };
  assert.equal(forbiddenTies({ ...r, prov: { by: 'ingest/wikidata' } } as never).length, 3);
  const g = guarded(r);
  assert.deepEqual((g.facts as { v: string }[]).map((f) => f.v), ['Writers Union of Egypt']);
  assert.deepEqual((g.rel as string[][]).map((x) => x[1]), ['topic/minister-of-information']);
  assert.deepEqual(forbiddenTies(g as never), []);
  // History keeps its facts: a person who died has the tie.
  assert.equal(forbiddenTies({ ...r, end: { y: 2009 }, prov: { by: 'ingest/wikidata' } } as never).length, 0);
});

test('the parts of the rule', () => {
  assert.equal(plainLine('Egyptian football player'), true);
  assert.equal(plainLine('Egyptian torturer'), false);
  assert.equal(plainLine('Egyptian '.repeat(20)), false);
  assert.equal(lineOfWork([]), undefined);
  assert.equal(lineOfWork(['poet', 'poet', 'judge']), 'Poet and judge');
});

test('every record of a person in the museum went through the guard', () => {
  let living = 0;
  for (const r of allRecords(['person'])) {
    if (!mayBeLiving(r as never)) continue;
    living++;
    const line = JSON.stringify(r);
    assert.equal(recordLine(JSON.parse(line)), line, r.id);
  }
  assert.ok(living > 1000, `${living} people may be living`);
});
