// The check of the hieroglyph engine (tools/check/hiero.ts) passes, and its helpers do what they say.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copiedText, fontFaces, hiero } from '../tools/check/hiero.ts';
import { readTestSet } from '../tools/check/hiero-set.ts';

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
