// The rule that makes a plain caption from the name of a file (tools/ingest/lib/plain-caption.ts).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { firstSentence, numberCaptions, plainCaption } from '../tools/ingest/lib/plain-caption.ts';

const ROOT = join(import.meta.dirname, '..');

test('the marks of a collection leave the caption', () => {
  const say = (t: string, d?: string) => plainCaption(t, d);
  assert.equal(say("Anba Antonios's monastery - panoramio"), "Anba Antonios's monastery");
  assert.equal(say('Cairo, Cairo Governorate, Egypt - panoramio - Mujaddara (14)'), 'Cairo, Cairo Governorate, Egypt');
  assert.equal(say('CAIRO. - The Tombs of the Khalifs. (n.d.) - front - TIMEA'), 'Cairo: The Tombs of the Khalifs');
  assert.equal(say('A Woman\'s Burden. (1911) - TIMEA'), 'A Woman\'s Burden. (1911)');
  assert.equal(say('Egypt. Cairo. Obelisk at Heliopolis LOC matpc.23044'), 'Egypt. Cairo. Obelisk at Heliopolis');
  assert.equal(say('Gateway. Karnak LCCN94514429'), 'Gateway. Karnak');
  assert.equal(say('The broken obelisk, Karnac, RP-F-F25403-AF'), 'The broken obelisk, Karnac');
  assert.equal(say('Flickr - Gaspa - Cairo, Shari El-Azhar (4)'), 'Cairo, Shari El-Azhar (4)');
  assert.equal(say('Mosque of Muhammad Ali (14772985376)'), 'Mosque of Muhammad Ali');
  assert.equal(say('Ibn Tulun Mosque, Cairo92'), 'Ibn Tulun Mosque, Cairo');
  assert.equal(say("Wooden columns from Histoire de l'art égyptien (1878) by Émile Prisse d'Avennes (1807-1879)."), "Wooden columns, a plate of Prisse d'Avennes, 1878");
});

test('the number of a tomb and a year stay', () => {
  assert.equal(plainCaption('Harpers (KV11)'), 'Harpers (KV11)');
  assert.equal(plainCaption('Tomb TT65'), 'Tomb TT65');
  assert.equal(plainCaption('The Citadel in 1867'), 'The Citadel in 1867');
  assert.equal(plainCaption('The Citadel, Cairo (5)'), 'The Citadel, Cairo (5)');
});

test('a name that says nothing gives way to the first sentence of the description', () => {
  assert.equal(plainCaption('AswanHighDamSouth', 'South side of the Aswan High Dam, seen from New-Kalabsha, Lake Nasser, Egypt'), 'South side of the Aswan High Dam, seen from New-Kalabsha, Lake Nasser, Egypt');
  assert.equal(plainCaption('Al-Ghuri Khanqah DSCF8701', 'Courtyard of the khanqah-mausoleum of the al-Ghuri complex, Cairo. More words.'), 'Courtyard of the khanqah-mausoleum of the al-Ghuri complex, Cairo');
  // Without a description the name stays: an empty caption is worse than a poor one.
  assert.equal(plainCaption('DSC 5684-01'), 'DSC 5684-01');
  assert.equal(firstSentence('This is a photo of a monument in Egypt identified by the ID', 90), '');
  assert.equal(firstSentence('This work was uploaded within an activity of a group. Feel free to ask.', 90), '');
});

test('pictures of one name get a number, and a number that is taken is not used again', () => {
  const recs = [{ id: 'media/commons-30', label: 'A mosque' }, { id: 'media/commons-4', label: 'A mosque' }, { id: 'media/commons-5', label: 'A mosque (1)' }, { id: 'media/commons-6', label: 'A gate' }];
  numberCaptions(recs, new Set(['media/commons-30', 'media/commons-4']));
  assert.deepEqual(recs.map((r) => r.label), ['A mosque (3)', 'A mosque (2)', 'A mosque (1)', 'A gate']);
});

test('no page of the museum shows a file name as a caption, or one caption for two of its pictures', () => {
  const label = new Map<string, string>();
  for (const f of readdirSync(join(ROOT, 'data', 'media'))) if (f.startsWith('commons-')) {
    for (const l of readFileSync(join(ROOT, 'data', 'media', f), 'utf8').split('\n')) if (l) { const r = JSON.parse(l) as { id: string; label: string }; label.set(r.id, r.label); }
  }
  const raw = /panoramio|TIMEA|matpc|LCCN|\bRP-F-|MET DP|\bDSC[FN]?[ -]?\d|\bIMG[ -]?\d|\.jpe?g\b|^\d{6}-/i;
  const bad: string[] = [];
  for (const f of readdirSync(join(ROOT, 'derived', 'pictures'))) for (const l of readFileSync(join(ROOT, 'derived', 'pictures', f), 'utf8').split('\n')) {
    if (!l) continue;
    const r = JSON.parse(l) as { id: string; img: string[] };
    const all = r.img.map((m) => label.get(m)).filter((x): x is string => x !== undefined);
    bad.push(...all.filter((x) => raw.test(x)).map((x) => `${r.id}: "${x}"`));
    if (new Set(all).size !== all.length) bad.push(`${r.id}: two pictures have one caption`);
  }
  assert.deepEqual(bad, []);
});
