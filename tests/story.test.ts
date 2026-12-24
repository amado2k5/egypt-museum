// The format of a story file (content/en/story/<slug>.md) and the record that the museum makes from it.
// The trial story is a .txt file: a .md file outside content/ is read as a document, and its links are tested as paths.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { loadStories, longViewFaults, PART_WORDS, VIEW_WORDS, parseStory, recordsOf, storyRecord, wordCount, type Story } from '../site/lib/story.ts';
import { Notes, prose, quranRef } from '../site/lib/prose.ts';

const FILE = resolve(import.meta.dirname, 'fixtures/story/trial-walk.txt');
const text = readFileSync(FILE, 'utf8');
const FRONT = '---\ntitle: A title\nkind: exhibit\nline: One line.\nby: a model\nwritten: 2026-12-24\n---\n\n';

test('a story file is read into its opening, its parts and their directives', () => {
  const s = parseStory(text, 'trial-walk.md', 'trial-walk');
  assert.equal(s.title, 'Trial walk along the river');
  assert.equal(s.kind, 'walk');
  assert.match(s.intro, /^This is trial text/);
  assert.deepEqual(s.parts.map((p) => p.title), ['Abu Simbel', 'Kom Ombo', 'Two accounts', 'Giza']);
  assert.deepEqual(s.parts.map((p) => p.n), [1, 2, 3, 4]);
  assert.equal(s.parts[0].place, 'monument/abu-simbel');
  assert.equal(s.parts[0].picture, 'media/commons-21975192');
  assert.deepEqual(s.parts[0].see, ['place/abu-simbel', 'place/aswan']);
  // No directive is left in the prose.
  for (const p of s.parts) assert.doesNotMatch(p.text + p.after, /^::/m);
});

test('labelled accounts are kept apart from the text before and after them', () => {
  const p = parseStory(text, 'trial-walk.md', 'trial-walk').parts[2];
  assert.deepEqual(p.views.map((v) => v.label), ['The first account', 'The second account']);
  assert.match(p.views[0].text, /^Trial text of the first account/);
  assert.equal(p.text, 'A trial part with two labelled accounts.');
  assert.equal(p.after, 'Text after the accounts.');
});

test('a mistake in a story file stops the build and names the line', () => {
  const bad = (body: string, want: RegExp) => assert.throws(() => parseStory(FRONT + body, 'x.md', 'x'), want);
  bad('## Part\n\nText.\n', /opens with a paragraph/);
  bad('Opening.\n', /at least one part/);
  bad('Opening.\n\n## Part\n', /has no text/);
  bad('Opening.\n\n# Title\n\n## Part\n\nText.\n', /no first-level heading/);
  bad(':: place place/giza\n\nOpening.\n\n## Part\n\nText.\n', /x\.md:9: .*before the first heading/);
  bad('Opening.\n\n## Part\n:: place giza\n\nText.\n', /x\.md:12: "giza" is not the id of a record/);
  bad('Opening.\n\n## Part\n:: place person/khufu\n\nText.\n', /a place or a monument/);
  bad('Opening.\n\n## Part\n:: picture place/giza\n\nText.\n', /a media record/);
  bad('Opening.\n\n## Part\n:: place place/giza\n:: place place/cairo\n\nText.\n', /already has a place/);
  bad('Opening.\n\n## Part\n:: sound media/x\n\nText.\n', /unknown directive "sound"/);
  bad('Opening.\n\n## Part\n\nText.\n\n:: end\n', /no view is open/);
  bad('Opening.\n\n## Part\n\nText.\n\n:: view Only one\n\nIts text.\n\n:: end\n', /has one view/);
  bad('Opening.\n\n## Part\n\n:: view One\n\n:: view Two\n\nText.\n\n:: end\n', /the view "One" .* has no text/);
  bad('Opening.\n\n## Part\n\n:: view\n\nText.\n', /a view needs its label/);
  // A directive never touches a line of prose: the citation checker reads the file by its paragraphs.
  bad('Opening.\n\n## Part\n:: place place/giza\nText.\n', /leave an empty line/);
  bad('Opening.\n\n## Part\n\nText.\n:: see place/giza\n', /leave an empty line/);
  // The front part of a story has three lines more than the front part of an account.
  assert.throws(() => parseStory('---\nby: a model\nwritten: 2026-12-24\n---\n\nOpening.\n\n## Part\n\nText.\n', 'x.md', 'x'), /needs "title:"/);
});

test('the record of a story names what the story features, and refuses a record that does not exist', () => {
  const s = parseStory(text, 'trial-walk.md', 'trial-walk');
  const { records, pictures } = recordsOf(s);
  // Places, "see" lists and the links of the prose; each id once.
  assert.deepEqual([...records].sort(), ['monument/abu-simbel', 'place/abu-simbel', 'place/aswan', 'place/edfu', 'place/giza', 'place/kom-ombo', 'place/memphis']);
  assert.deepEqual(pictures, ['media/commons-21975192', 'media/commons-151901926', 'media/commons-38128163']);
  const known = new Set([...records, ...pictures]);
  const r = storyRecord(s, (id) => known.has(id));
  assert.equal(r.id, 'story/trial-walk');
  assert.equal(r.kind, 'walk');
  assert.equal(r.label, 'Trial walk along the river');
  assert.deepEqual(r.img, ['media/commons-21975192']);
  assert.equal(r.rel?.length, 7);
  assert.ok(r.rel?.every((e) => e[0] === 'features'));
  known.delete('place/edfu');
  assert.throws(() => storyRecord(s, (id) => known.has(id)), /place\/edfu/);
});

test('the text of a part is short enough for one screen', () => {
  // Markers and the addresses of links are not words that a visitor reads.
  assert.equal(wordCount('The king [Khufu](/person/khufu/) built it. {cite:some-book p.12 "built|king"}'), 5);
  const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ') + '.';
  const story = (part: string) => FRONT + 'Opening.\n\n## Part\n\n' + part + '\n';
  assert.doesNotThrow(() => parseStory(story(words(PART_WORDS)), 'x.md', 'x'));
  assert.throws(() => parseStory(story(words(PART_WORDS + 1)), 'x.md', 'x'), /has 121 words; a part has at most 120/);
  const views = (n: number) => `Text.\n\n:: view One\n\n${words(n)}\n\n:: view Two\n\nText.\n\n:: end`;
  assert.doesNotThrow(() => parseStory(story(views(VIEW_WORDS)), 'x.md', 'x'));
  assert.throws(() => parseStory(story(views(VIEW_WORDS + 1)), 'x.md', 'x'), /the view "One" .* has 91 words/);
});

test('a verse of the Qur\'an is cited by its numbers, linked to the reader, and never printed', () => {
  assert.deepEqual(quranRef('12:21'), { loc: 'sura 12 (Yusuf), verse 21', url: 'https://islam.museum/en/words/quran/12/#v21' });
  assert.deepEqual(quranRef('28:7-13'), { loc: 'sura 28 (Al-Qasas), verses 7 to 13', url: 'https://islam.museum/en/words/quran/28/#v7' });
  // The numbers are tested against the table of the suras: sura 12 has 111 verses, and there are 114 suras.
  assert.doesNotThrow(() => quranRef('12:111'));
  assert.throws(() => quranRef('12:112'), /Sura 12 of the Qur'an has 111 verses/);
  assert.throws(() => quranRef('115:1'), /no sura 115/);
  assert.throws(() => quranRef('12:0'), /has 111 verses/);
  assert.throws(() => quranRef('12:30-21'), /has 111 verses/);
  assert.throws(() => quranRef('Yusuf 21'), /<sura>:<verse>/);
  assert.throws(() => quranRef(''), /<sura>:<verse>/);
  // In prose the marker becomes a numbered note; the note carries the words and the address.
  const notes = new Notes();
  const html = prose('The sura tells that he was sold in Egypt. {cite:quran 12:21}', notes).s;
  assert.match(html, /<sup class="cite">/);
  assert.equal(notes.list.length, 1);
  assert.equal(notes.list[0].id, 'source/quran');
  assert.equal(notes.list[0].loc, 'sura 12 (Yusuf), verse 21');
  assert.equal(notes.list[0].url, 'https://islam.museum/en/words/quran/12/#v21');
});

test('a part names its period, and the period is an edge of the record', () => {
  const s = parseStory(FRONT + 'Opening.\n\n## Part\n\n:: period period/roman\n\nText.\n', 'x.md', 'x');
  assert.equal(s.parts[0].period, 'period/roman');
  assert.ok(recordsOf(s).records.includes('period/roman'));
  assert.throws(() => parseStory(FRONT + 'Opening.\n\n## Part\n\n:: period place/cairo\n\nText.\n', 'x.md', 'x'), /a period is a period record/);
});

test('a long view follows the order of time and does not stop at Cleopatra', () => {
  const start: Record<string, number> = { 'period/old-kingdom': -2670, 'period/roman': -30, 'period/fatimid': 969, 'period/ottoman': 1517 };
  const make = (periods: (string | undefined)[], kind = 'long-view') => parseStory(FRONT.replace('kind: exhibit', `kind: ${kind}`)
    + 'Opening.\n' + periods.map((p, i) => `\n## Part ${i + 1}\n\n${p ? `:: period ${p}\n\n` : ''}Text.\n`).join(''), 'x.md', 'x');
  const faults = (s: Story) => longViewFaults(s, (id) => start[id], 639).join('\n');
  const old = 'period/old-kingdom', rom = 'period/roman', fat = 'period/fatimid', ott = 'period/ottoman';
  assert.equal(faults(make([old, old, rom, rom, fat, fat, ott, ott])), '');
  assert.match(faults(make([old, old, rom, rom, rom, fat, ott, ott])), /3 of 8 parts are later than the year 639/);
  assert.match(faults(make([old, rom, old, rom, fat, fat, ott, ott])), /goes back in time/);
  assert.match(faults(make([old, old, rom, rom, fat, fat, ott])), /at least 8 parts/);
  assert.match(faults(make([old, old, undefined, rom, fat, fat, ott, ott])), /needs its period/);
  assert.match(faults(make([old, old, rom, rom, fat, fat, ott, 'period/none'])), /not a period with a first year/);
  // The rule is for long views only.
  assert.equal(faults(make([rom, old], 'exhibit')), '');
});

test('every story of the museum can be read by the build', () => {
  // The build stops at the first fault; here a writer sees it in a second. An empty list would prove nothing.
  assert.ok(loadStories().length >= 20);
});
