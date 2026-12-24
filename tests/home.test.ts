// Tests of the home page and of the night picture: the lights, the way of a story, the records from every age, the
// records of a day.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { frameOf, lights, nightSvg, routeMap } from '../site/lib/night.ts';
import type { R, Store } from '../site/lib/store.ts';
import { dayBest } from '../site/templates/calendar.ts';
import { acrossAges } from '../site/templates/home.ts';

const square: [number, number][] = [[25, 22], [35, 22], [35, 31], [25, 31], [25, 22]];
const rec = (id: string, more: Record<string, unknown> = {}): R => ({ id, cls: id.split('/')[0], kind: 'x', label: id, sort: id, url: `/${id}/`, ...more }) as unknown as R;
const storeOf = (more: Record<string, unknown>): Store => ({ byClass: new Map(), byId: new Map(), inChapter: new Map(), chapters: [], ...more }) as unknown as Store;

test('the night picture: north is up, east is right, and a record holds latitude first', () => {
  const f = frameOf(square, 0, 100, 0);
  const aswan = f.at(32.9, 24.09), cairo = f.at(31.24, 30.04), siwa = f.at(25.52, 29.2);
  assert.ok(aswan[1] > cairo[1], 'Aswan lies below Cairo');
  assert.ok(siwa[0] < cairo[0], 'Siwa lies to the left of Cairo');
  assert.ok(f.inside(31.24, 30.04) && !f.inside(30.04, 40));
  const store = storeOf({ byClass: new Map([['place', [
    rec('place/cairo', { kind: 'city', geo: [30.04, 31.24] }), rec('place/hamlet', { geo: [24.09, 32.9] }),
    rec('place/far', { geo: [51.5, -0.1] }), rec('place/none'), rec('place/doubt', { geo: [30, 31], flags: ['doubtful-position'] }),
  ]]]) });
  assert.deepEqual(lights(store, f).map((r) => r.id), ['place/cairo', 'place/hamlet']);
  const svg = nightSvg(store, f, square);
  assert.ok(svg.includes(`M${cairo.map((v) => Math.round(v * 2) / 2).join(' ')}h0`), 'the light of Cairo stands where Cairo is');
});

test('the way of a story: all stops, or one stop close by; nothing for a stop with no position', () => {
  const stops = [{ n: 1, geo: [24.09, 32.9] as [number, number] }, { n: 2 }, { n: 3, geo: [30.04, 31.24] as [number, number] }];
  assert.equal(String(routeMap(stops) && (routeMap(stops) as { s: string }).s).match(/<circle/g)?.length, 2);
  assert.equal(routeMap(stops, 2), '');
  assert.equal(routeMap([{ n: 1 }]), '');
  const near = (routeMap(stops, 3) as { s: string }).s;
  assert.match(near, /class="here"/);
  assert.match(near, /viewBox="[\d.]+ [\d.]+ 260 200"/);
});

test('one from every age: the hand-made list in its own order, only with a picture; an unknown address stops the build', () => {
  const media = rec('media/a', { file: { base: 'a', w: [320], fmt: 'avif', ow: 10, oh: 10 } });
  const byId = new Map([media, rec('person/narmer', { img: ['media/a'] }), rec('person/umm-kulthum'), rec('monument/al-azhar', { img: ['media/a'] })].map((r) => [r.id, r]));
  const row = (ages: string[]) => acrossAges(storeOf({ byId, site: { ages } })).map((r) => r.id);
  assert.deepEqual(row(['person/narmer', 'person/umm-kulthum', 'monument/al-azhar']), ['person/narmer', 'monument/al-azhar']);
  assert.throws(() => row(['person/nobody']), /not in the museum/);
});

test('the ages on the home page: most of them after Cleopatra, and no two of the same record', () => {
  const ages = (JSON.parse(readFileSync(new URL('../site/config/site.json', import.meta.url), 'utf8')) as { ages: string[] }).ages;
  assert.equal(new Set(ages).size, ages.length);
  assert.ok(ages.length >= 12 && ages.length % 4 === 0);
  assert.ok(ages.length - 1 - ages.indexOf('person/cleopatra') > ages.length / 2, 'more than half of the row comes after Cleopatra');
});

test('the records of a day: events and people of Egypt, shown in the order of the years', () => {
  const day = (id: string, y: number, imp: number, desc = '') => ({ r: rec(id, { imp, desc }), y, what: 'start' }) as unknown as Parameters<typeof dayBest>[0][number];
  const singer = day('person/a', 1950, 3, 'Egyptian singer'), revolt = day('event/b', 1952, 2), khedive = day('person/c', 1805, 2, 'Khedive of Egypt');
  const galba = day('person/galba', -3, 2, 'Roman emperor'), nasser = day('person/nasser', 1918, 1, 'President');
  assert.deepEqual(dayBest([singer, revolt, khedive, galba, nasser]).map((e) => e.r.id), ['person/c', 'person/nasser', 'person/a', 'event/b']);
  assert.deepEqual(dayBest([singer, revolt, khedive, nasser], 2).map((e) => e.r.id), ['person/nasser', 'event/b']);
  assert.deepEqual(dayBest([galba]), [], 'the birth of a Roman emperor is no day in the history of Egypt');
});
