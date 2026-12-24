// The readings of the royal names: free text of an infobox to a reading, a transliteration and a meaning.
// The texts are lines of tests/fixtures/hiero/wikipedia-royal-readings.jsonl (CC BY-SA 4.0).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Notes } from '../site/lib/prose.ts';
import { parseRoyal, royalCounts, royalOf } from '../site/lib/royal.ts';
import type { R, Store } from '../site/lib/store.ts';
import { royalPlate } from '../site/templates/signs.ts';
import { royalLine } from '../tools/ingest/lib/royal-names.ts';
import { linesOf, readingOf, readingsOf } from '../tools/ingest/lib/royal-readings.ts';

test('a reading, a transliteration and a meaning are told apart, in any order', () => {
  assert.deepEqual(readingOf("{{center|''Menkheperre''<br/>Lasting is the Manifestation of [[Ra|Re]]<ref name=\"Clayton 104\">Clayton, Peter.</ref>}}"),
    { say: 'Menkheperre', means: 'Lasting is the Manifestation of Re' });
  assert.deepEqual(readingOf("{{center|Wadjet renput<br />''wꜢḏt-rnpwt''<br />Flourishing of years{{sfn|Leprohon|2013|p=98}}}}"),
    { say: 'Wadjet renput', tl: 'wꜢḏt-rnpwt', means: 'Flourishing of years' });
  assert.deepEqual(readingOf("{{center|''iṯi m sḫm ḥḳꜢ ṯl''<br />''Itji em sekhem heqa tjel''<br />Who has seized with (his own) power, the ruler of [[Tjaru|Sile]]}}"),
    { tl: 'iṯi m sḫm ḥḳꜢ ṯl', say: 'Itji em sekhem heqa tjel', means: 'Who has seized with (his own) power, the ruler of Sile' });
  assert.deepEqual(readingOf('Kanakht Merymaat ("Mighty Bull who loves Equity")'), { say: 'Kanakht Merymaat', means: 'Mighty Bull who loves Equity' });
});

test('a transliteration without special letters is not taken for a meaning', () => {
  assert.deepEqual(readingOf("Sebkay<br>''Sb-k3jj''"), { say: 'Sebkay', tl: 'Sb-k3jj' });
  assert.deepEqual(readingOf("''Iuput meryamun''<br>''Jwpwtj mrj-jmn''"), { say: 'Iuput meryamun', tl: 'Jwpwtj mrj-jmn' });
  // One word after the name can be anything: it is left out.
  assert.deepEqual(readingOf('Taharqa<br>Taharqa'), { say: 'Taharqa' });
});

test('a line that ends with a comma goes on, and a second name is not mixed in', () => {
  assert.equal(readingOf('Nisut Bity Nebmaat Nebty<br>"King of Upper and Lower Egypt,<br>he of the two ladies"')?.means, 'King of Upper and Lower Egypt, he of the two ladies');
  assert.deepEqual(readingOf("Hor-Nebmaat<br>''Ḥr-nb-mꜣꜥt''<br>Second Horus name: Hor-Nebmaat Snefru"), { say: 'Hor-Nebmaat', tl: 'Ḥr-nb-mꜣꜥt' });
});

test('a line that ends with a small word goes on, and a note on doubt is not a meaning', () => {
  assert.equal(readingOf('Aakheperre<br>Who overpowers the nine bows and<br>who takes all lands')?.means, 'Who overpowers the nine bows and who takes all lands');
  assert.deepEqual(readingOf('Kakai<br>Uncertain translation: may be a short form'), { say: 'Kakai' });
  assert.deepEqual(readingOf("Senusret<br>''S(j) n Wsrt''"), { say: 'Senusret', tl: 'S(j) n Wsrt' });
});

test('a field that cannot be told apart gives nothing', () => {
  for (const s of ['unknown', 'Unknown, possibly [[Wazad]] (after Ryholt)', 'Swtj (?)', "<br>'''Neferneferuaten''' (plus epithet)", '', "'''[[Turin King List|Turin canon]]:'''<br>Kheredseneb"]) assert.equal(readingOf(s), undefined, s);
});

test('the lines are plain words, and the readings go by the kind of name', () => {
  assert.deepEqual(linesOf("{{center|1=Sahure{{break}}''sꜣḥ.w.rꜥ''{{break}}''He who is close to Ra''}}"), ['Sahure', 'sꜣḥ.w.rꜥ', 'He who is close to Ra']);
  const row = (parameter: string, text: string) => ({ article: 'X', revision: 1, parameter, text });
  assert.deepEqual(readingsOf([row('prenomen', 'Menkheperre'), row('nomen', 'unknown'), row('titulary_notes', 'Menkheperre')]), { throne: { say: 'Menkheperre' } });
});

test('a reading goes from the tool through the file to the page, and only with signs that are shown', () => {
  const a = { article: 'X', revision: 1, date: '2026-12-24', names: [{ kind: 'throne' as const, param: 'prenomen', mdc: 'ra', text: '𓇳' }], refused: [], skipped: [] };
  const line = parseRoyal(royalLine('person/x', a, { throne: { say: 'Ra', means: 'The sun' }, birth: { say: 'No signs' } })).get('person/x');
  assert.deepEqual(line?.read, { throne: { say: 'Ra', means: 'The sun' } });
  // The page of a real record: every reading of its line stands on the plate.
  const store = { byId: new Map() } as unknown as Store;
  const html = String(royalPlate(store, { id: 'person/hatshepsut', cls: 'person', slug: 'hatshepsut', label: 'Hatshepsut', src: [] } as unknown as R, new Notes()));
  const read = Object.values(royalOf('person/hatshepsut')?.read ?? {});
  assert.equal(read.length, 5);
  for (const r of read) for (const words of [r.say, r.tl, r.means]) if (words) assert.ok(html.includes(words), words);
  assert.doesNotMatch(html, /gives no reading/);
});

test('a name without a reading says so, and the page on accessibility counts from the same file', () => {
  const store = { byId: new Map() } as unknown as Store;
  assert.match(String(royalPlate(store, { id: 'person/a', cls: 'person', slug: 'a', label: 'A', src: [] } as unknown as R, new Notes())), /gives no reading/);
  const { kinds, readings } = royalCounts();
  assert.ok(readings > 700 && readings < kinds, `${readings} of ${kinds}`);
});
