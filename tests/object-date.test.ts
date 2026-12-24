import assert from 'node:assert/strict';
import { test } from 'node:test';
import { midYear, ordinalSpan, parseDateText, readSpan, spanFromSource, timeInDescription } from '../tools/ingest/lib/object-date.ts';

test('a century and a millennium have no year 0 at either end', () => {
  assert.deepEqual(ordinalSpan(1, 'century', 'ce'), [1, 100]);
  assert.deepEqual(ordinalSpan(1, 'century', 'bce'), [-100, -1]);
  assert.deepEqual(ordinalSpan(3, 'millennium', 'bce'), [-3000, -2001]);
  assert.deepEqual(ordinalSpan(2, 'century', 'ce'), [101, 200]);
});

const texts: [string, { b?: number; e?: number; p: string; open?: string } | undefined][] = [
  ['ca. 1479–1425 B.C.', { b: -1479, e: -1425, p: 'circa' }],
  ['664-525 BCE', { b: -664, e: -525, p: 'year' }],
  ['1539 - 1075 BCE', { b: -1539, e: -1075, p: 'year' }],
  // Around the year 1: the year before 1 CE is 1 BCE (-1). There is no year 0.
  ['1st century BCE', { b: -100, e: -1, p: 'century' }],
  ['1st century CE', { b: 1, e: 100, p: 'century' }],
  ['1st century BCE–1st century CE', { b: -100, e: 100, p: 'century' }],
  ['2nd century BCE–2nd century CE', { b: -200, e: 200, p: 'century' }],
  ['30 B.C.–A.D. 14', { b: -30, e: 14, p: 'year' }],
  ['100 BCE-300 CE', { b: -100, e: 300, p: 'year' }],
  ['1 BCE - 1 CE', { b: -1, e: 1, p: 'year' }],
  ['A.D. 1–100', { b: 1, e: 100, p: 'year' }],
  ['ca. 1 CE', { b: 1, e: 1, p: 'circa' }],
  ['0', undefined],
  // Other forms that museums write.
  // A bound is not the year of the object: it is never stored as an exact year, and the word of the source is kept.
  // (Until the review of the objects this test expected the precision "year".)
  ['after 600 CE', { b: 600, p: 'circa', open: 'after' }],
  ['664 BCE or later', { b: -664, p: 'circa', open: 'or later' }],
  ['332–30 BCE or later', { b: -332, p: 'circa', open: 'or later' }],
  ['New Kingdom (1539 BCE) or later', { b: -1539, p: 'circa', open: 'or later' }],
  ['Post 300 BCE', { b: -300, p: 'circa', open: 'after' }],
  ['before 1928', { e: 1928, p: 'circa', open: 'before' }],
  ['ca. 4th century BCE or later', { b: -400, p: 'century', open: 'or later' }],
  ['3rd millennium BCE', { b: -3000, e: -2001, p: 'millennium' }],
  ['5th/6th century', { b: 401, e: 600, p: 'century' }],
  ['mid 7th-late 4th century BCE', { b: -700, e: -301, p: 'century' }],
  ['302–9 CE', { b: 302, e: 309, p: 'year' }],
  ['1028 AH/AD 1618-1619', { b: 1618, e: 1619, p: 'year' }],
  // A dynasty number is not a year.
  ['Dynasty 21–25, ca. 1070–664 B.C.', { b: -1070, e: -664, p: 'circa' }],
  // A modern copy stands in the time of its original.
  ['A.D. 1913–1916; original ca. 1400 B.C.', { b: -1400, e: -1400, p: 'circa' }],
  ['1920–1921; orignal ca. 1396–1386 BCE', { b: -1396, e: -1386, p: 'circa' }],
  // The forms that the review of the objects found read wrongly. Each one is a date text of a museum, as written.
  // Years of the Old Stone Age, with the comma of the thousands.
  ['ca. 300,000–90,000 B.C.', { b: -300000, e: -90000, p: 'circa' }],
  ['ca. 400,000–240,000 B.C.', { b: -400000, e: -240000, p: 'circa' }],
  ['ca. 90,000–35,000 B.C.', { b: -90000, e: -35000, p: 'circa' }],
  ['before c. 10,000 BCE', { e: -10000, p: 'circa', open: 'before' }],
  // The era right after the digits, a stray hyphen, a doubled hyphen.
  ['1307-664BC', { b: -1307, e: -664, p: 'year' }],
  ['305-30BC', { b: -305, e: -30, p: 'year' }],
  ['305- 30BC', { b: -305, e: -30, p: 'year' }],
  ['1938BC-1759BC', { b: -1938, e: -1759, p: 'year' }],
  ['305-BCE - 30 BCE', { b: -305, e: -30, p: 'year' }],
  ['1675 -- 1252 BCE', { b: -1675, e: -1252, p: 'year' }],
  ['1292BC-1190', { b: -1292, e: -1190, p: 'year' }],
  ['100bc-300AD', { b: -100, e: 300, p: 'year' }],
  // Years with a minus sign.
  ['-2300 to -1780 (B.C.)', { b: -2300, e: -1780, p: 'year' }],
  ['-0663 to -0525 (B.C.)', { b: -663, e: -525, p: 'year' }],
  ['-1000 (B.C.)', { b: -1000, e: -1000, p: 'year' }],
  // The era before the number, and a year beside a century.
  ['BC 2nd Century', { b: -200, e: -101, p: 'century' }],
  ['BC 1st Century', { b: -100, e: -1, p: 'century' }],
  ['BC 3rd- BC 1st Century', { b: -300, e: -1, p: 'century' }],
  ['BC 3rd Century-BC 1st Century', { b: -300, e: -1, p: 'century' }],
  ['BC 1500-BC 3rd Century', { b: -1500, e: -201, p: 'century' }],
  ['BC1500-BC3rd Century', { b: -1500, e: -201, p: 'century' }],
  ['BC 1500-3rd Century', { b: -1500, e: -201, p: 'century' }],
  ['perhaps 4th century–30 BCE', { b: -400, e: -30, p: 'century' }],
  // The days of a month are no years.
  ['January 4-9, 1868', { b: 1868, e: 1868, p: 'year' }],
  ['12/27/1922 CE', { b: 1922, e: 1922, p: 'year' }],
  // "circa" in its short forms, and a question mark.
  ['c 100 CE', { b: 100, e: 100, p: 'circa' }],
  ['c 400 BCE', { b: -400, e: -400, p: 'circa' }],
  ['946-736 BCE (?) (Third Intermediate Period)', { b: -946, e: -736, p: 'circa' }],
  // Ten years.
  ["1890's", { b: 1890, e: 1899, p: 'decade' }],
  ['ca 1870s', { b: 1870, e: 1879, p: 'decade' }],
  // One era before a span is the era of the whole span.
  ['BC 3rd-2nd century', { b: -300, e: -101, p: 'century' }],
  ['A.D. 1-100', { b: 1, e: 100, p: 'year' }],
  // "2000s BCE" is no decade of our time.
  ['late 2000s BCE', undefined],
  // Not read with certainty: nothing is guessed.
  ['19890 - 1630 BCE', undefined],
  ['1550-1996 BCE', undefined],
  ['26th - 30th dynasties', undefined],
];

for (const [text, want] of texts) {
  // A key with no value and a missing key are the same here: both go through JSON.
  test(`date text "${text}"`, () => assert.deepEqual(JSON.parse(JSON.stringify(parseDateText(text) ?? null)), want ?? null));
}

test('a source year 0 means "no value": it is never written', () => {
  assert.deepEqual(spanFromSource('', 0, 0), {});
  assert.deepEqual(spanFromSource('', 0, 100), { end: { y: 100, p: 'year' } });
  assert.deepEqual(spanFromSource('', -100, 0), { start: { y: -100, p: 'year' } });
  assert.deepEqual(spanFromSource('', 0, 0, 'numbers'), {});
});

test('years on both sides of the year 1 are kept as they are', () => {
  assert.deepEqual(spanFromSource('', -1, 1), { start: { y: -1, p: 'year' }, end: { y: 1, p: 'year' } });
  assert.deepEqual(spanFromSource('', 1, 1), { start: { y: 1, p: 'year' }, end: { y: 1, p: 'year' } });
  assert.deepEqual(spanFromSource('', -1, -1), { start: { y: -1, p: 'year' }, end: { y: -1, p: 'year' } });
  assert.deepEqual(spanFromSource('', '0276', '0282'), { start: { y: 276, p: 'year' }, end: { y: 282, p: 'year' } });
});

// Until the review of the objects the start was kept and the end dropped ("-5"). A pair of years that runs
// backward says that one of them is wrong, and nothing says which: the record gets no date.
test('years that run backward are refused, both of them', () => {
  assert.deepEqual(spanFromSource('', -5, -10), {});
  assert.deepEqual(readSpan('', -5, -10), { span: {}, refused: 'order' });
});

test('the text leads for the Met: a century number in the year fields is not a year', () => {
  assert.deepEqual(spanFromSource('3rd century', 3, 3), { start: { y: 201, p: 'century' }, end: { y: 300, p: 'century' } });
  assert.deepEqual(spanFromSource('ca. 1479–1425 B.C.', -1479, -1425), { start: { y: -1479, p: 'circa' }, end: { y: -1425, p: 'circa' } });
});

test('the middle of a span is never the year 0', () => {
  assert.equal(midYear({ start: { y: -1 }, end: { y: 1 } }), 1);
  assert.equal(midYear({ start: { y: -5 }, end: { y: 5 } }), 1);
  assert.equal(midYear({ start: { y: -30 }, end: { y: 14 } }), -8);
  assert.equal(midYear({ start: { y: 100 } }), 100);
  assert.equal(midYear({}), undefined);
});

test('a date that cannot be right is refused, and never mended by a guess', () => {
  // "2500" for an object of the Old Kingdom: a year after the year of the run.
  assert.deepEqual(readSpan('2500', undefined, undefined, 'text', 2026), { span: {}, refused: 'future' });
  assert.deepEqual(readSpan('', 100, 3500, 'text', 2026), { span: {}, refused: 'future' });
  assert.deepEqual(readSpan('1870', undefined, undefined, 'text', 2026).span, { start: { y: 1870, p: 'year' }, end: { y: 1870, p: 'year' } });
  // An end before the start in the text: the text is not read, and the record gets no date.
  assert.deepEqual(readSpan('1550-1996 BCE'), { span: {}, refused: 'unread' });
  assert.deepEqual(readSpan('19890 - 1630 BCE'), { span: {}, refused: 'unread' });
  // Numbers that run backward, with no text that can be read.
  assert.deepEqual(readSpan(undefined, 1730, 1570), { span: {}, refused: 'order' });
  assert.deepEqual(readSpan('30 BCE–300 BCE', -30, -300, 'numbers'), { span: {}, refused: 'order' });
  assert.deepEqual(readSpan('120 CE–4 CE', 120, 4, 'numbers'), { span: {}, refused: 'order' });
  // Penn writes "1293" beside a text of years before the common era: the number is no year of this date.
  assert.deepEqual(readSpan('1292 - 11890 BCE', 1293, undefined), { span: {}, refused: 'unread' });
  // The numbers are used where the text is not read and does not speak against them.
  assert.deepEqual(readSpan('late 2000s BCE', -2000, -1000, 'numbers').span, { start: { y: -2000, p: 'century' }, end: { y: -1000, p: 'century' } });
  // A text with no number in it is no failure.
  assert.deepEqual(readSpan('Late Period'), { span: {} });
});

test('the numbers of a museum lead, but not against the era that its own text states', () => {
  // The Art Institute: -1069 and 664 beside "about 1069–664 BCE".
  assert.deepEqual(readSpan('Third Intermediate Period, Dynasty 21–25 (about 1069–664 BCE)', -1069, 664, 'numbers'),
    { span: { start: { y: -1069, p: 'circa' }, end: { y: -664, p: 'circa' } }, refused: 'numbers-against-text' });
  // Cleveland: -1980 and 1801 beside "1980–1801 BCE".
  assert.deepEqual(readSpan('1980–1801 BCE', -1980, 1801, 'numbers').span, { start: { y: -1980, p: 'year' }, end: { y: -1801, p: 'year' } });
  // The Walters: -200 and 1 beside "2nd-1st century BC".
  assert.deepEqual(readSpan('2nd-1st century BC (Greco-Roman)', -200, 1, 'numbers').span, { start: { y: -200, p: 'century' }, end: { y: -1, p: 'century' } });
  // Numbers and text agree: the numbers stand.
  assert.deepEqual(readSpan('100 BCE-300 CE', -100, 300, 'numbers'), { span: { start: { y: -100, p: 'year' }, end: { y: 300, p: 'year' } } });
});

test('a date that the museum marks as approximate or doubts is never stored as an exact year', () => {
  assert.deepEqual(readSpan('Late Period, Dynasty 26–31 (?) (664–332 BCE)', -664, -332, 'numbers').span, { start: { y: -664, p: 'circa' }, end: { y: -332, p: 'circa' } });
  assert.deepEqual(readSpan('Late Period, Dynasty 26 or later (664–525 BCE)', -664, -525, 'numbers').span, { start: { y: -664, p: 'circa' }, end: { y: -525, p: 'circa' } });
  assert.deepEqual(readSpan('c. 1985–1773 BCE', -1985, -1773, 'numbers').span, { start: { y: -1985, p: 'circa' }, end: { y: -1773, p: 'circa' } });
  // The text is garbled, the numbers are used, and the "ca." of the text still counts.
  assert.deepEqual(readSpan('ca. 853c664 BCE', -872, -664).span, { start: { y: -872, p: 'circa' }, end: { y: -664, p: 'circa' } });
  // "or later": only the start, with the word of the source.
  assert.deepEqual(readSpan('664 BCE or later', -664, 0).span, { start: { y: -664, p: 'circa', note: 'or later' } });
});

test('"completed by 10 CE" is a bound; the ruler after "by" is not', () => {
  assert.deepEqual(readSpan('completed by 10 CE', 10, 10).span, { end: { y: 10, p: 'circa', note: 'or earlier' } });
  assert.deepEqual(readSpan('117-111 BCE, issued by Ptolemy X (Soter II)', -117, -111, 'numbers').span, { start: { y: -117, p: 'year' }, end: { y: -111, p: 'year' } });
});

test('the description of an object of the Museo Egizio tells the period and the years', () => {
  assert.deepEqual(timeInDescription('Wooden comb of the Egyptian Middle Kingdom, 1980–1700 BCE, in the collection of Museo Egizio'),
    { words: 'Egyptian Middle Kingdom', span: spanFromSource('1980–1700 BCE') });
  assert.equal(timeInDescription('Jar of the Egyptian Late Period, in the collection of Museo Egizio')?.words, 'Egyptian Late Period');
  assert.equal(timeInDescription('Painting of the Nile, in the collection of the museum'), undefined);
  assert.equal(timeInDescription(undefined), undefined);
});
