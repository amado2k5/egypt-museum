import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inOrder, isScholarly, plainLabel, plainLetters } from '../tools/ingest/lib/plain-names.ts';

test('a gazetteer name gets plain letters', () => {
  assert.equal(plainLetters('Abū al Maţāmīr al Baḩrī'), 'Abu al Matamir al Bahri');
  assert.equal(plainLetters('‘Izbat Maḩmūd Thābit'), 'Izbat Mahmud Thabit');
  assert.equal(plainLetters('Abd al ‘Az̧īm Abū al ‘Aţā'), 'Abd al Azim Abu al Ata');
  assert.equal(plainLetters('Abū ad Dirdā’'), 'Abu ad Dirda');
  assert.equal(plainLetters('Ţurá al Ḩajjārah'), 'Tura al Hajjarah');
});
test('an ayn or a hamza inside a word stays as an apostrophe', () => {
  assert.equal(plainLetters('Zāwiyat Nu‘aym'), "Zawiyat Nu'aym");
  assert.equal(plainLetters('Abd al-ʻAẓīm Ibrāhīm Maṭaʻnī'), "Abd al-Azim Ibrahim Mata'ni");
});
test('the German and French letters of a catalogue become the English ones', () => {
  assert.equal(plainLetters('ʿAlī al-Ǧirīšaẗ'), 'Ali al-Jirisha');
  assert.equal(plainLetters('Nabīl Rāġib'), 'Nabil Raghib');
  assert.equal(plainLetters('ʿAbd-al-Ḥalīm H̱afāǧī'), 'Abd-al-Halim Khafaji');
  assert.equal(plainLetters('Aḥmad ibn Ibrāhı̄m al-Nı̄sābūrı̄'), 'Ahmad ibn Ibrahim al-Nisaburi');
});
test('Turkish, French and other names keep their letters', () => {
  for (const n of ['Evliya Çelebi', 'Şehzade Ali Vâsib', 'François Mireur', 'Milovan Jakšić', 'Jean-François Champollion', 'Tefta Tashko-Koço']) assert.equal(isScholarly('person', n), false, n);
  assert.equal(isScholarly('monument', 'Casa d’Italia'), false);
  assert.equal(isScholarly('place', 'Şūl'), true);
  assert.equal(isScholarly('place', 'Batn-Ihrît'), true);
  assert.equal(plainLetters('Nag‘ el-Attâb'), 'Nag el-Attab');
});
test('the scholarly form stands among the names, once, and a second run changes nothing', () => {
  const rec: Record<string, unknown> = { id: 'place/x', label: 'Abū Şuql', names: [{ t: 'أبي صقل', lang: 'ar', s: 0 }, { t: 'Abu Suql', lang: 'und-Latn', type: 'variant', s: 0 }] };
  plainLabel(rec);
  assert.equal(rec.label, 'Abu Suql');
  assert.deepEqual(rec.names, [{ t: 'أبي صقل', lang: 'ar', s: 0 }, { t: 'Abū Şuql', lang: 'ar-Latn', type: 'variant', s: 0 }]);
  const again = structuredClone(rec); plainLabel(again);
  assert.deepEqual(again, rec);
});
test('an object keeps the title of its museum', () => {
  const rec: Record<string, unknown> = { id: 'object/x', label: 'Fragment, Kitāb al-Ḥayawān' };
  plainLabel(rec);
  assert.equal(rec.label, 'Fragment, Kitāb al-Ḥayawān');
});
test('an ayn typed as an apostrophe goes at the start of a word; a phrase in quotation marks stays', () => {
  for (const [a, b] of [["'Abd Allah al-Fakihi, the grammarian", 'Abd Allah al-Fakihi, the grammarian'], ["'Ala' al-Din al-Baji", 'Ala al-Din al-Baji'], ["Abu'l-'Abbas al-Nashi'", "Abu'l-Abbas al-Nashi"], ["Mosque of Sidi Abu'l- 'Abbas al-Mursi", "Mosque of Sidi Abu'l- Abbas al-Mursi"]]) {
    assert.equal(isScholarly('person', a!), true, a); assert.equal(plainLetters(a!), b);
  }
  for (const n of ["Al-Suyuti named 'supreme qadi' by the caliph", "Al-Mutanabbi's ode 'O festival, in what state have you returned?'", "Izz al-Din, 'Qadi of the Realms'", "Shi'ism in Egypt", "Pharaoh's Island"]) assert.equal(isScholarly('event', n), false, n);
});
test('the order of a library catalogue is turned round, a title stays', () => {
  assert.equal(inOrder('Hayb, Aḥmad Fawzī'), 'Aḥmad Fawzī Hayb');
  assert.equal(inOrder('Jād, ʿImād'), 'ʿImād Jād');
  assert.equal(inOrder('Yūsāb, Coptic Bishop of Akhmīm'), 'Yūsāb, Coptic Bishop of Akhmīm');
  assert.equal(inOrder('Tanḥum ben Joseph, of Jerusalem'), 'Tanḥum ben Joseph, of Jerusalem');
});
