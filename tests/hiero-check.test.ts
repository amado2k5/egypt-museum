// The check of the hieroglyph engine (tools/check/hiero.ts) passes, and its helpers do what they say.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tables } from '../site/lib/hiero/data.ts';
import { royalOf } from '../site/lib/royal.ts';
import { copiedText, fontFaces, hiero, royalLineProblems, signRecordProblems } from '../tools/check/hiero.ts';
import { readCorpus, readTestSet } from '../tools/check/hiero-set.ts';
import { byArticle, namesOfArticle, prefixStrings, type RoyalLine } from '../tools/ingest/lib/royal-names.ts';

test('check:hiero reports no problem', async () => {
  const problems = await hiero.run();
  assert.deepEqual(problems.map((p) => `${p.file}: ${p.message}`), []);
});

test('the test set has at least 40 strings and each kind that the specification names', () => {
  const { strings, problems } = readTestSet();
  assert.deepEqual(problems, []);
  assert.ok(strings.length >= 40, String(strings.length));
  const ids = new Set(strings.map((s) => s.id));
  for (const id of ['khufu', 'hatshepsut-throne', 'thutmose-3-throne', 'akhenaten-throne', 'tutankhamun-throne',
    'ramesses-2-throne', 'cleopatra', 'kemet', 'vertical', 'horizontal', 'insert-top-start', 'insert-bottom-start',
    'insert-top-end', 'insert-bottom-end', 'insert-middle', 'insert-top', 'insert-bottom', 'overlay', 'cluster-3',
    'rtl-ramesses-2']) {
    assert.ok(ids.has(id), id);
  }
  assert.ok(strings.some((s) => s.rtl));
  // Every string of Wikipedia names its article and revision.
  for (const s of strings.filter((one) => one.source === 'wikipedia')) assert.match(s.cite, /^English Wikipedia, ".+", revision \d+, parameter \w+$/);
});

test('copiedText reads the text of the HTML as a browser copies it', () => {
  assert.equal(copiedText('<span class="q"><span class="s">A</span><span class="k">B</span></span>'), 'AB');
  assert.equal(copiedText('<span class="k">A</span><svg class="g"><path d="M0 0"/></svg>B'), 'AB');
  assert.equal(copiedText('A<br>B &amp; &lt;C&gt;'), 'A\nB & <C>');
});

test('fontFaces reads the files and the ranges of a stylesheet', () => {
  const css =
    '@font-face{font-family:"X";src:url(../fonts/hiero/hiero-a.0123456789.woff2) format("woff2");' +
    'font-display:block;unicode-range:U+13000-13001,U+1300E}\n.hiero{font-family:"X"}';
  assert.deepEqual(fontFaces(css), [
    { file: 'site/fonts/hiero/hiero-a.0123456789.woff2', ranges: [[0x13000, 0x13001], [0x1300e, 0x1300e]] },
  ]);
});

// The names of one ruler as the names file has them, and as the fixture gives them. No code is typed here.
const ROWS = readCorpus();
const LINE = royalOf('person/hatshepsut')!;
const FIXTURE = namesOfArticle(byArticle(ROWS).get(LINE.article)!, prefixStrings(ROWS));
const PERSONS = new Set(['person/hatshepsut']);
const changed = (change: (line: RoyalLine) => void): string => {
  const line = structuredClone(LINE);
  change(line);
  return royalLineProblems(line, FIXTURE, PERSONS).join(' | ');
};

test('a line of the names file with no fault has no problem', () => {
  assert.deepEqual(royalLineProblems(LINE, FIXTURE, PERSONS), []);
});

test('a name with no code, or with signs that its code does not give, is a fault', () => {
  assert.match(changed((l) => { l.names[0].mdc = ''; }), /has no code in the Manuel de Codage/);
  // The signs of another name under this code: the page would show signs that the code beside them does not give.
  assert.match(changed((l) => { l.names[0].text = l.names[1].text; }), /does not have the signs that its code gives/);
  // A frame taken away: the code alone no longer gives the ring that the text has.
  const framed = LINE.names.findIndex((n) => n.frame);
  assert.ok(framed >= 0);
  assert.match(changed((l) => { delete l.names[framed].frame; }), /does not have the signs that its code gives/);
  assert.match(changed((l) => { (l.names[0] as { kind: string }).kind = 'pet'; }), /a kind that the museum does not know/);
  assert.match(changed((l) => { (l.names[framed] as { frame: string }).frame = 'box'; }), /a frame that the museum does not know/);
  assert.match(changed((l) => { l.names[0].mdc += '-nosuchcode'; }), /a code that the converter refuses/);
});

test('a line that is not what the fixture gives, or that is of no person record, is a fault', () => {
  assert.match(changed((l) => { l.revision += 1; }), /does not have the names that .* gives for "Hatshepsut"/);
  assert.match(changed((l) => { l.names.pop(); }), /does not have the names that/);
  assert.match(changed((l) => { l.names = []; }), /has no name/);
  assert.match(changed((l) => { l.date = '19 November 2026'; }), /does not name its article, the revision and the day/);
  assert.match(royalLineProblems(LINE, undefined, PERSONS).join(), /has no article "Hatshepsut"/);
  assert.match(royalLineProblems(LINE, FIXTURE, new Set()).join(), /is not a person record of the museum/);
});

test('a sign record must have one sign, its code point and the code of the engine', () => {
  const { codeOf } = tables();
  const [cp, code] = [...codeOf][0];
  const [otherCp, otherCode] = [...codeOf][1];
  const sign = String.fromCodePoint(cp);
  const good = { id: 'sign/x', label: code, names: [{ t: sign, lang: 'egy' }], ext: { unicode: cp.toString(16).toUpperCase() } };
  assert.deepEqual(signRecordProblems(good, codeOf), { found: [], text: sign });
  assert.match(signRecordProblems({ ...good, ext: { unicode: otherCp.toString(16).toUpperCase() } }, codeOf).found.join(), /gives the code point/);
  assert.match(signRecordProblems({ ...good, ext: {} }, codeOf).found.join(), /gives the code point none/);
  assert.match(signRecordProblems({ ...good, label: otherCode }, codeOf).found.join(), /the engine knows U\+[0-9A-F]+ as /);
  assert.match(signRecordProblems({ ...good, label: '' }, codeOf).found.join(), /has no code/);
  // No sign, two signs in one name, two names, or a name in another language.
  for (const names of [[], [{ t: sign + sign, lang: 'egy' }], [{ t: sign, lang: 'egy' }, { t: sign, lang: 'egy' }], [{ t: sign, lang: 'en' }]]) {
    assert.deepEqual(signRecordProblems({ ...good, names }, codeOf), { found: ['does not have one name in Egyptian of one sign'] });
  }
  // A sign that the engine does not know has no code there.
  assert.match(signRecordProblems({ ...good, names: [{ t: 'A', lang: 'egy' }], ext: { unicode: '41' } }, codeOf).found.join(), /as no sign/);
});
