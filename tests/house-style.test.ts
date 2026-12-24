// The house style of labels and descriptions (tools/ingest/lib/house-style.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capital, eras, houseStyle, linkWords } from '../tools/ingest/lib/house-style.ts';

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
