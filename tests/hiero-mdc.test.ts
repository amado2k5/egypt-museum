// Manuel de Codage to Unicode and back (site/lib/hiero/mdc.ts).
// The codes of names come from the test set and from the corpus of Wikipedia infoboxes; none is typed from memory.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tables } from '../site/lib/hiero/data.ts';
import {
  MdcError, codeForSign, mdcToUnicode, numeralCodes, signForCode, unicodeToMdc,
} from '../site/lib/hiero/mdc.ts';
import { parseHiero } from '../site/lib/hiero/parse.ts';
import { readCorpus, readTestSet } from '../tools/check/hiero-set.ts';

const hex = (text: string): string => Array.from(text, (ch) => ch.codePointAt(0)!.toString(16).toUpperCase()).join(' ');

test('the wordmark Kemet is four signs', () => {
  const kemet = readTestSet().strings.find((s) => s.id === 'kemet')!;
  assert.equal(kemet.text, '\u{1318E}\u{13153}\u{133CF}\u{13296}');
  assert.equal(mdcToUnicode('I6-G17-X1-O49').text, kemet.text);
  assert.equal(mdcToUnicode('km-m-t-niwt').text, kemet.text);
});

test('a code is a Gardiner code, a phonetic code or a code point', () => {
  assert.equal(signForCode('A1'), 0x13000);
  assert.equal(signForCode('anx'), 0x132f9);
  assert.equal(signForCode('U+13000'), 0x13000);
  assert.equal(signForCode('AA1'), signForCode('Aa1'));
  assert.equal(signForCode('zz'), undefined);
  assert.equal(codeForSign(0x13000), 'A1');
});

test('the operators give the format controls', () => {
  // ":" is the vertical joiner, "*" the horizontal joiner, "-" a new quadrat.
  assert.equal(hex(mdcToUnicode('i-mn:n-Htp:t*p').text), '131CB 133E0 13430 13216 132B5 13430 133CF 13431 132AA');
  // "*" binds before ":", so no brackets are written.
  assert.equal(hex(mdcToUnicode('p*t:pt').text), '132AA 13431 133CF 13430 131EF');
  assert.equal(hex(mdcToUnicode('(A1*B1):Z2').text), '13000 13431 13050 13430 133E5');
  // A backslash mirrors the sign before it.
  assert.equal(hex(mdcToUnicode('A1\\').text), '13000 13440');
  // A blank and a line break.
  assert.equal(hex(mdcToUnicode('A1-..-B1').text), '13000 13441 13050');
  assert.equal(hex(mdcToUnicode('A1!B1').text), '13000 A 13050');
});

test('a cartouche, a serekh and a Hwt enclosure keep their signs in the text', () => {
  assert.equal(hex(mdcToUnicode('<-ra-mn-xpr->').text), '13379 1343C 131F3 133E0 131A3 1343D 1337A');
  assert.equal(hex(mdcToUnicode('<S-A1->').text), '13258 1343C 13000 1343D 13282');
  assert.equal(hex(mdcToUnicode('<h1-A1-h2>').text), '13258 1343C 13000 1343D 1325C');
});

test('an unknown code is an error with its place, never a guess', () => {
  assert.throws(() => mdcToUnicode('A1-ZZ9'), (error: unknown) => {
    assert.ok(error instanceof MdcError);
    assert.equal(error.column, 4);
    assert.match(error.message, /the code "ZZ9" is not a known sign/);
    return true;
  });
  assert.throws(() => mdcToUnicode('<-A1'), /an enclosure is not closed/);
  assert.throws(() => mdcToUnicode('A1-)-B1'), /a sign is expected here/);
});

test('what the converter changes is reported as a warning', () => {
  assert.deepEqual(mdcToUnicode('A1:').warnings, ['":" has no sign after it and is dropped']);
  assert.deepEqual(mdcToUnicode('12').warnings, ['the number 12 is written with the numeral V20 and Z15A']);
  assert.match(mdcToUnicode('G5&xa').warnings[0], /no insertion rule for "G5&xa"/);
  assert.match(mdcToUnicode('D54\\').warnings[0], /changes its meaning when it is mirrored/);
  assert.deepEqual(mdcToUnicode('ra-mn-xpr').warnings, []);
  // A small form of WikiHiero is written as the sign itself, with a warning. The code comes from the table.
  const small = [...tables().wikihiero.keys()].find((code) => /[sS]$/.test(code) && signForCode(code) === signForCode(code.slice(0, -1)))!;
  assert.deepEqual(mdcToUnicode(small).warnings, [`the small form "${small}" is written as the sign itself`]);
  assert.equal(mdcToUnicode(small).text, mdcToUnicode(small.slice(0, -1)).text);
  // A phonetic code that ends in "s" is no small form: no name of the corpus has that warning.
  const corpus = readCorpus();
  const plain = corpus.find((row) => row.article === 'Hatshepsut' && row.parameter === 'horus_hiero')!;
  assert.ok(plain.mdc.split(/[-:*]/).includes('s'));
  assert.deepEqual(mdcToUnicode(plain.mdc).warnings, []);
  let smallForms = 0;
  for (const row of corpus) {
    try {
      smallForms += mdcToUnicode(row.mdc).warnings.filter((w) => w.startsWith('the small form')).length;
    } catch (error) {
      if (!(error instanceof MdcError)) throw error;
    }
  }
  assert.equal(smallForms, 0);
});

test('numbers are written with the numeral signs', () => {
  assert.deepEqual(numeralCodes(12), ['V20', 'Z15A']);
  assert.equal(numeralCodes(0), null);
});

test('the lost signs of WikiHiero are the lost signs of Unicode', () => {
  assert.equal(hex(mdcToUnicode('HASH').text), '13443');
  assert.equal(hex(mdcToUnicode('A1-H_HASH-V_HASH-Q_HASH').text), '13000 13446 13445 13444');
});

test('Unicode to Manuel de Codage gives one canonical code', () => {
  assert.equal(unicodeToMdc(mdcToUnicode('<-ra-mn-xpr->').text), '<-N5-Y5-L1->');
  assert.equal(unicodeToMdc(mdcToUnicode('i-mn:n-Htp:t*p').text), 'M17-Y5:N35-R4:X1*Q3');
  assert.equal(unicodeToMdc(mdcToUnicode('A1\\').text), 'A1\\');
  assert.equal(unicodeToMdc(mdcToUnicode('<S-A1->').text), '<S-A1->');
});

test('an insertion can name its place, and the inverse writes the place where "&" alone gives another', () => {
  // Figure 11-2 of the Unicode Standard: G25 with X1 at the bottom end corner.
  const text = '\u{1315C}\u{13435}\u{133CF}';
  assert.equal(mdcToUnicode('G25&[be]X1').text, text);
  assert.equal(unicodeToMdc(text), 'G25&[be]X1');
  // I10 with A1 at the bottom start corner is what "&" alone gives, so the place is not written.
  assert.equal(unicodeToMdc('\u{13193}\u{13433}\u{13000}'), 'I10&A1');
  assert.equal(mdcToUnicode('I10&A1').text, '\u{13193}\u{13433}\u{13000}');
  // Two insertions on one sign.
  assert.equal(hex(mdcToUnicode('A1&[ts]X1&[be]X1').text), '13000 13432 133CF 13435 133CF');
  assert.throws(() => mdcToUnicode('A1&[ts]'), /a sign is expected here/);
});

test('every string of the test set makes the round trip', () => {
  const { strings, problems } = readTestSet();
  assert.deepEqual(problems, []);
  assert.ok(strings.length >= 40);
  for (const s of strings) {
    // The inverse does not write damage marks, and Manuel de Codage has no rotation by variation selector.
    if (/[\u{13447}-\u{13455}\u{FE00}-\u{FE0F}]/u.test(s.text)) continue;
    const canonical = unicodeToMdc(s.text);
    assert.equal(mdcToUnicode(canonical).text, s.text, `${s.id}: ${canonical}`);
    assert.equal(unicodeToMdc(mdcToUnicode(canonical).text), canonical, `${s.id}: the canonical code is stable`);
  }
});

test('the royal names of Wikipedia: all but the faulty ones parse, and each makes the round trip', () => {
  const rows = readCorpus();
  assert.equal(rows.length, 1347);
  const refused: string[] = [];
  for (const row of rows) {
    let text: string;
    try {
      text = mdcToUnicode(row.mdc).text;
    } catch (error) {
      assert.ok(error instanceof MdcError, String(error));
      refused.push(row.mdc);
      continue;
    }
    assert.deepEqual(parseHiero(text).problems, [], row.mdc);
    assert.equal(mdcToUnicode(unicodeToMdc(text)).text, text, row.mdc);
  }
  // The 16 that are refused hold a code that is not a sign ("?", "v", "THREE", "Z2s") or broken markup.
  assert.equal(refused.length, 16, refused.join(' | '));
});

test('the tables are complete enough to name every sign of the font', () => {
  const t = tables();
  assert.equal(t.glyphs.size, 4499);
  for (const cp of t.glyphs.keys()) {
    const code = codeForSign(cp);
    assert.equal(signForCode(code), cp, `U+${cp.toString(16)} ${code}`);
  }
});
