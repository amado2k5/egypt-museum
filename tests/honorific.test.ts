// The honorifics that the builder adds (site/lib/honorific.ts): the sign after the first mention of the Prophet
// Muhammad on a page, the formula after the first mention of each Companion, and nothing anywhere else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FORMULA, SIGN, honNames, honorify, newHonState } from '../site/lib/honorific.ts';
import { Notes, plain, prose } from '../site/lib/prose.ts';

const names = honNames({
  companions: [
    ['Amr ibn al-As', 'm', 'person/amr-ibn-al-as'],
    ['Abdullah ibn Amr ibn al-As', 'm', 'person/abdullah-ibn-amr'],
    ['Maria al-Qibtiyya', 'f', 'person/maria-al-qibtiyya'],
    ["Abu al-Darda' (Uwaymir)", 'm', 'person/abu-al-darda'],
    ['Salim', 'm', 'person/salim'],
  ],
  prophets: ['Joseph', 'Yusuf', 'Moses', 'Daniel'],
}, [['/person/amr-ibn-al-as/', 'person/amr-ibn-al-as'], ['/person/salim-the-freedman/', 'person/salim']]);
const run = (html: string, state = newHonState()) => honorify(html, state, names);

test('the Prophet takes the sign once on a page, at the first mention', () => {
  const state = newHonState();
  assert.equal(run('<p>A letter of the Prophet Muhammad reached Egypt.</p>', state), `<p>A letter of the Prophet Muhammad ${SIGN} reached Egypt.</p>`);
  assert.equal(run('<p>The Prophet sent it in 628.</p>', state), '<p>The Prophet sent it in 628.</p>', 'the second part of the same page');
  assert.equal(run('<p>The Prophet sent it.</p>'), `<p>The Prophet ${SIGN} sent it.</p>`);
  assert.equal(run('<p>They heard the Messenger of God.</p>'), `<p>They heard the Messenger of God ${SIGN}.</p>`);
});

test('a name that goes on is another name, and takes no formula', () => {
  assert.equal(run('<p>The official Amr ibn al-As al-Tanukhi came.</p>'), '<p>The official Amr ibn al-As al-Tanukhi came.</p>');
  assert.equal(run('<p>Amr ibn al-As ibn Nobody came.</p>'), '<p>Amr ibn al-As ibn Nobody came.</p>');
  // The next plain mention of the Companion still takes it.
  assert.equal(run('<p>Amr ibn al-As al-Tanukhi came. Amr ibn al-As ruled.</p>'), `<p>Amr ibn al-As al-Tanukhi came. Amr ibn al-As ${FORMULA.m} ruled.</p>`);
});

test('the sign belongs to Muhammad alone: another prophet named beside the title takes none', () => {
  assert.equal(run('<p>The tomb of the Prophet Daniel stands in Alexandria.</p>'), '<p>The tomb of the Prophet Daniel stands in Alexandria.</p>');
  assert.equal(run('<p>Sura 12 tells of Joseph, the Prophet, in Egypt.</p>'), '<p>Sura 12 tells of Joseph, the Prophet, in Egypt.</p>');
  assert.equal(run('<p>the Prophet <a href="/person/x/">Moses</a> left.</p>'), '<p>the Prophet <a href="/person/x/">Moses</a> left.</p>', 'the name stands in a link');
  assert.equal(run('<p>A statue of the Prophet of Atum Pa-iry-kap.</p>'), '<p>A statue of the Prophet of Atum Pa-iry-kap.</p>', 'the title of an Egyptian priest');
  assert.equal(run('<p>They followed the Prophet of Islam.</p>'), `<p>They followed the Prophet ${SIGN} of Islam.</p>`);
  assert.equal(run('<p>The Prophet Daniel is one; the Prophet came later.</p>'), `<p>The Prophet Daniel is one; the Prophet ${SIGN} came later.</p>`);
});

test('a possessive keeps its letter: the sign stands after it', () => {
  assert.equal(run('<p>The Prophet&#39;s letter is lost.</p>'), `<p>The Prophet&#39;s ${SIGN} letter is lost.</p>`);
  assert.equal(run("<p>Amr ibn al-As's army crossed.</p>"), `<p>Amr ibn al-As's ${FORMULA.m} army crossed.</p>`);
});

test('a Companion takes the formula once on a page; a woman takes hers', () => {
  const state = newHonState();
  assert.equal(run('<p>Amr ibn al-As led the army. Amr ibn al-As built a mosque.</p>', state), `<p>Amr ibn al-As ${FORMULA.m} led the army. Amr ibn al-As built a mosque.</p>`);
  assert.equal(run('<p>Amr ibn al-As died in Egypt.</p>', state), '<p>Amr ibn al-As died in Egypt.</p>');
  assert.equal(run('<p>Maria al-Qibtiyya came from Egypt.</p>'), `<p>Maria al-Qibtiyya ${FORMULA.f} came from Egypt.</p>`);
});

test('a name inside a link takes the formula after the link, and a link to the record is enough', () => {
  assert.equal(run('<p><a href="/person/amr-ibn-al-as/">Amr ibn al-As</a> led the army.</p>'), `<p><a href="/person/amr-ibn-al-as/">Amr ibn al-As</a> ${FORMULA.m} led the army.</p>`);
  assert.equal(run('<p><a href="/person/amr-ibn-al-as/">Amr</a> led the army.</p>'), `<p><a href="/person/amr-ibn-al-as/">Amr</a> ${FORMULA.m} led the army.</p>`, 'a short form of the name in the link');
  assert.equal(run('<p><a href="/person/muhammad/">the Prophet Muhammad</a> wrote.</p>'), `<p><a href="/person/muhammad/">the Prophet Muhammad</a> ${SIGN} wrote.</p>`);
});

test('a longer name wins, and a name that is a part of another name is left alone', () => {
  assert.equal(run('<p>Abdullah ibn Amr ibn al-As wrote traditions.</p>'), `<p>Abdullah ibn Amr ibn al-As ${FORMULA.m} wrote traditions.</p>`);
  assert.equal(run('<p>Muhammad ibn Amr ibn al-As is another man.</p>'), '<p>Muhammad ibn Amr ibn al-As is another man.</p>');
});

test('a label with a second name in parentheses is found by its first part, with either apostrophe', () => {
  assert.equal(run('<p>Abu al-Darda&#39; judged in Damascus.</p>'), `<p>Abu al-Darda&#39; ${FORMULA.m} judged in Damascus.</p>`);
  assert.equal(run('<p>Abu al-Darda’ judged in Damascus.</p>'), `<p>Abu al-Darda’ ${FORMULA.m} judged in Damascus.</p>`);
});

test('a name of one word is not looked for in the text, only through a link to its record', () => {
  assert.equal(run('<p>Salim ruled in 1517.</p>'), '<p>Salim ruled in 1517.</p>');
  assert.equal(run('<p><a href="/person/salim-the-freedman/">Salim</a> was freed.</p>'), `<p><a href="/person/salim-the-freedman/">Salim</a> ${FORMULA.m} was freed.</p>`);
});

test('headings, tables and the numbers of notes are left alone', () => {
  assert.equal(run('<h2>Amr ibn al-As and the Prophet</h2><p>Text.</p>'), '<h2>Amr ibn al-As and the Prophet</h2><p>Text.</p>');
  assert.equal(run('<table><tr><td>Amr ibn al-As</td></tr></table>'), '<table><tr><td>Amr ibn al-As</td></tr></table>');
  const state = newHonState();
  run('<h2>Amr ibn al-As</h2>', state);
  assert.equal(state.companions.size, 0, 'a heading does not use up the first mention');
});

test('prose and plain text of one page share the state of the page', () => {
  const notes = new Notes();
  const a = prose('Amr ibn al-As led the army {cite:butler-the-arab-conquest-of-egypt-1902 p.200}.', notes).s;
  assert.match(a, /Amr ibn al-As \(may God be pleased with him\) led the army<sup class="cite">/);
  const b = plain('Amr ibn al-As founded Fustat.', notes).s;
  assert.doesNotMatch(b, /may God be pleased/);
  assert.doesNotMatch(prose('The gods of Thebes and the prophets of Amun served the temple.', new Notes()).s, /hon/);
});
