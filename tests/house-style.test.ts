// The house style of labels and descriptions (tools/ingest/lib/house-style.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capital, eras, opening, houseStyle, linkWords, onePoint, ordinals, plainFact, properNames, rawMarks, saidValue } from '../tools/ingest/lib/house-style.ts';

test('the eras are BCE and CE, after the year', () => {
  for (const [from, to] of [
    ['Textile, 332BC-642AD', 'Textile, 332 BCE-642 CE'],
    ['Meroitic Period, 30 BC–364 AD, from Nubia', 'Meroitic Period, 30 BCE–364 CE, from Nubia'],
    ['Seals (limestone), AD 300-700 (Late Antique)', 'Seals (limestone), 300-700 CE (Late Antique)'],
    ['Fatimid Dynasty, 1210 AH/AD 1796', 'Fatimid Dynasty, 1210 AH/1796 CE'],
    ['8th century AH/AD 14th century (Mamluk)', '8th century AH/14th century CE (Mamluk)'],
    ['Amulet, -1539-1292BC', 'Amulet, 1539–1292 BCE'],
    ['fragment, BC 1500-BC 3rd Century', 'fragment, BCE 1500-BCE 3rd Century'],
    ['Greek physician (1st century AD)', 'Greek physician (1st century CE)'],
    ['2487-2475 BCE', '2487-2475 BCE'],
    ['A museum in Vancouver, BC', 'A museum in Vancouver, BC'],
  ]) assert.equal(eras(from), to);
  assert.equal(eras(eras('332BC-642AD')), eras('332BC-642AD'));
});

test('a label starts with a capital, and the Arabic article keeps its small letter', () => {
  assert.equal(capital('monument', 'mosque of Muṣṭafā Mīrzā'), 'Mosque of Muṣṭafā Mīrzā');
  assert.equal(capital('person', 'al-Shihab al-Tusi'), 'al-Shihab al-Tusi');
  assert.equal(capital('person', 'sara albadry'), 'Sara Albadry');
  assert.equal(capital('object', 'ae coin'), 'AE coin');
  assert.equal(capital('topic', 'iPhone'), 'iPhone');
  assert.equal(capital('sign', 'a1'), 'a1');
});

test('the mark of a link gives its words, and the title of a book stays as it is printed', () => {
  assert.equal(linkWords('author of [[work/nihayat|Nihayat al-Arab]] and more'), 'author of Nihayat al-Arab and more');
  const book = { id: 'source/x', label: 'Egypt, 332 BC to AD 642', desc: 'A history.' };
  houseStyle(book);
  assert.equal(book.label, 'Egypt, 332 BC to AD 642');
});

test('eras with points are written as the others', () => {
  assert.equal(eras('1 Tetradrachm, Egypt, 305-283 B.C.E'), '1 Tetradrachm, Egypt, 305-283 BCE');
  assert.equal(eras('Marriage Document, July 3, 449 B.C.E. Papyrus, ink'), 'Marriage Document, July 3, 449 BCE. Papyrus, ink');
  assert.equal(eras('June 12, 427 B.C.E. (date written). Papyrus'), 'June 12, 427 BCE (date written). Papyrus');
  assert.equal(eras('Statuette, 2nd century B.C., 200–101 BCE, found in Egypt.'), 'Statuette, 2nd century BCE, 200–101 BCE, found in Egypt.');
  assert.equal(eras('Dynasty 19 1295–1186 B.C.'), 'Dynasty 19 1295–1186 BCE.');
  assert.equal(eras('Egyptian Surgical Instruments: B.C. 146'), 'Egyptian Surgical Instruments: 146 BCE');
  assert.equal(eras('7th-1st Century BC (Late Period)'), '7th-1st Century BCE (Late Period)');
  assert.equal(eras('Shabti, 664–343 B.C'), 'Shabti, 664–343 BCE');
  assert.equal(eras('A coin of A.D. 300'), 'A coin of 300 CE');
  assert.equal(eras('A house in Vancouver, B.C.'), 'A house in Vancouver, B.C.');
});

test('a description starts with words, and not with a code', () => {
  assert.equal(opening('= Q12211846 — archaeological site in Egypt'), 'Archaeological site in Egypt');
  assert.equal(opening('C. 1246–c. 1316, nagid of Egyptian Jewry'), 'c. 1246–c. 1316, nagid of Egyptian Jewry');
  assert.equal(opening('C.8'), 'C.8');
});

test('the marks of a wiki, broken letters and a space before a comma do not reach a page', () => {
  assert.equal(rawMarks('From [[Karnak]]'), 'From Karnak');
  assert.equal(rawMarks('مسجد {{الحرمين}}'), 'مسجد الحرمين');
  assert.equal(rawMarks('Church of the Virgin]]'), 'Church of the Virgin');
  assert.equal(rawMarks('CimetiÃ¨re copte'), 'Cimetière copte');
  assert.equal(rawMarks('Bequest of A &amp; B'), 'Bequest of A & B');
  // The Walters export doubled its quotation marks.
  assert.equal(rawMarks('King with ""Blue Crown""'), 'King with "Blue Crown"');
  assert.equal(rawMarks('A Citizen ,a Detective and a Thief'), 'A Citizen, a Detective and a Thief');
  assert.equal(rawMarks('In a Day , In a Month'), 'In a Day, In a Month');
  assert.equal(rawMarks('A text that is clean, and stays so.'), 'A text that is clean, and stays so.');
});

test('a word for "nothing" is no value, and a time in a fact has the eras of the museum', () => {
  assert.equal(saidValue('nan'), '');
  assert.equal(saidValue('to be done; Antiquities'), 'Antiquities');
  assert.equal(saidValue('Unknown'), '');
  assert.equal(saidValue('Unknown man of Thebes'), 'Unknown man of Thebes');
  assert.equal(plainFact({ k: 'credit line', v: 'nan' }), undefined);
  assert.deepEqual(plainFact({ k: 'date', v: 'ca. 1400 B.C.' }), { k: 'date', v: 'ca. 1400 BCE' });
  assert.deepEqual(plainFact({ k: 'inventory number', v: 'BC 12' }), { k: 'inventory number', v: 'BC 12' });
  assert.deepEqual(plainFact({ k: 'height', v: 12 }), { k: 'height', v: 12 });
  const rec: Record<string, unknown> = { id: 'object/x', label: 'nubie , a view', facts: [{ k: 'maker', v: 'unknown' }, { k: 'period', v: 'Ptolemaic, 332–30 BC' }] };
  houseStyle(rec);
  assert.equal(rec.label, 'Nubie, a view');
  assert.deepEqual(rec.facts, [{ k: 'period', v: 'Ptolemaic, 332–30 BCE' }]);
});

test('two full stops in a row are one, three stay, and a title keeps its own', () => {
  assert.equal(onePoint('Three mosques on the street.. Painting.'), 'Three mosques on the street. Painting.');
  assert.equal(onePoint('He waits... and goes'), 'He waits... and goes');
  const film = { id: 'work/x', label: 'Too Little Love.. Too Much Violence', desc: 'A film..' };
  houseStyle(film);
  assert.deepEqual(film, { id: 'work/x', label: 'Too Little Love.. Too Much Violence', desc: 'A film.' });
});

test('the ending of a number is English', () => {
  for (const [from, to] of [
    ['21th Sultan of the Ottoman Empire (1691–1695)', '21st Sultan of the Ottoman Empire (1691–1695)'],
    ['Egyptian pharaoh of the 22th Dynasty', 'Egyptian pharaoh of the 22nd Dynasty'],
    ['the 3th and the 103th', 'the 3rd and the 103rd'],
    ['the 11th, 12th, 13th, 20th, 111th and 1st', 'the 11th, 12th, 13th, 20th, 111th and 1st'],
  ]) assert.equal(ordinals(from), to);
});

test('the names of peoples, lands and faiths have a capital', () => {
  for (const [from, to] of [
    ['Coin (billon), roman period (egyptian), 243-244', 'Coin (billon), Roman period (Egyptian), 243-244'],
    ['Textile, coptic (historically identified as)', 'Textile, Coptic (historically identified as)'],
    ['A roman-era fort', 'A Roman-era fort'],
    ['Social and sports club in cairo, Egypt', 'Social and sports club in Cairo, Egypt'],
    ['the romance of an egyptologist, www.egypt.org/cairo', 'the romance of an egyptologist, www.egypt.org/cairo'],
  ]) assert.equal(properNames(from), to);
});

test('empty fields of a catalogue leave no row of commas', () => {
  assert.equal(plainFact({ k: 'object name', v: 'Inlay, eye,,,,asdfsdf' })?.v, 'Inlay, eye');
  assert.equal(plainFact({ k: 'object name', v: 'Relief,, Tomb of Neferu' })?.v, 'Relief, Tomb of Neferu');
});
