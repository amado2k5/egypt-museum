// What the open API says about a record (site/lib/api.ts), read from the records of the museum.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INBOUND_MAX, recordJson } from '../site/lib/api.ts';
import { openapi } from '../site/lib/openapi.ts';
import { load, type R } from '../site/lib/store.ts';
import { API_CLASSES } from '../workers/site/src/route.js';

const store = load();
const get = (id: string) => store.byId.get(id)!;
const all = [...store.byId.values()];
type Answer = Record<string, any>;
const answer = (r: R): Answer => recordJson(store, r, { page: r.url }) as Answer;

test('a record gives its sources, its terms and its relations in both directions', () => {
  const a = answer(get('person/hatshepsut'));
  assert.equal(a.api, 'https://egypt.islam.museum/api/v1/person/hatshepsut.json');
  assert.ok(a.sources.length && a.sources.every((s: Answer) => s.id && s.label));
  assert.ok(a.connections.some((c: Answer) => !c.inverse) && a.connections.some((c: Answer) => c.inverse));
  const reign = a.connection_counts.find((c: Answer) => c.type === 'in_reign_of' && c.inverse);
  assert.ok(reign.total > INBOUND_MAX);
  assert.equal(reign.listed, INBOUND_MAX);
  assert.equal(a.connections.filter((c: Answer) => c.type === 'in_reign_of' && c.inverse).length, INBOUND_MAX);
});

test('a hidden picture is never handed out, and human remains carry a notice', () => {
  const hidden = all.filter((r) => r.flags?.includes('prophet-depiction'));
  const never = all.filter((r) => r.flags?.includes('no-depiction'));
  assert.ok(hidden.length && never.length);
  for (const r of hidden) assert.equal(answer(r).media, undefined, r.id);
  for (const r of never) assert.equal(answer(r).pictures, undefined, r.id);
  const hiddenIds = new Set(hidden.map((r) => r.id));
  for (const r of all) if (r.img?.some((id) => hiddenIds.has(id))) assert.ok(!(answer(r).pictures ?? []).some((p: Answer) => hiddenIds.has(p.id)), r.id);
  const remains = all.filter((r) => r.cls === 'media' && r.file && r.flags?.includes('human-remains'));
  assert.ok(remains.length);
  for (const r of remains) assert.match(answer(r).media.notice, /human remains/, r.id);
});

test('the terms of a record are those of its sources', () => {
  const osm = all.find((r) => r.cls === 'place' && r.src.some((s) => s.id === 'source/openstreetmap'))!;
  assert.equal(answer(osm).licence.terms, 'odbl');
  const im = all.find((r) => r.own === 'im' && r.desc && r.x?.ds === undefined)!;
  assert.equal(answer(im).licence.summary, 'CC BY-SA 4.0');
  // A record that asks for credit names whom to credit.
  for (const r of all.filter((_, i) => i % 200 === 0)) {
    const { licence } = answer(r);
    assert.ok(licence.data, r.id);
    if (licence.terms === 'credit') assert.ok(licence.credit.length, r.id);
  }
});

test('the OpenAPI description is whole: every reference is there, every address is named once', () => {
  const d = openapi(store, [...API_CLASSES], 'person/hatshepsut') as Answer;
  const text = JSON.stringify(d);
  for (const m of text.matchAll(/"#\/components\/schemas\/(\w+)"/g)) assert.ok(d.components.schemas[m[1]!], m[1]);
  const ids = Object.values(d.paths).map((p: any) => p.get.operationId);
  assert.equal(new Set(ids).size, ids.length);
  for (const [path, p] of Object.entries<any>(d.paths)) {
    const inPath = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    assert.deepEqual((p.get.parameters ?? []).filter((x: Answer) => x.in === 'path').map((x: Answer) => x.name), inPath, path);
  }
});
