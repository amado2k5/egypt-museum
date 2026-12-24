import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arCore, arKey, arPlain, countWords, districtBase, districtType, latKey, latinWords, namesAHamlet, Romaniser, Spacer, tidyOad } from '../tools/ingest/lib/placenames.ts';

test('arPlain removes the words that only tell two places apart', () => {
  assert.equal(arPlain('السالمية (دمياط)'), 'السالمية');
  assert.equal(arPlain('خلف، الفيوم'), 'خلف');
  assert.equal(arPlain('  كفر   الشيخ '), 'كفر الشيخ');
});

test('arKey is the same for spellings of one name', () => {
  assert.equal(arKey('الإسكندرية'), arKey('الاسكندرية'));
  assert.equal(arKey('بنى سويف'), arKey('بني سويف'));
  assert.equal(arKey('كفرعبدالشهيدشنودة'), arKey('كفر عبد الشهيد شنودة'));
  assert.equal(arKey('مغاغه'), arKey('مغاغة'));
  assert.notEqual(arKey('طنطا'), arKey('طنطة ب'));
});

test('arCore leaves out the word for the kind of unit', () => {
  assert.equal(arCore('مدينة طنطا'), arKey('طنطا'));
  assert.equal(arCore('مدينه مغاغه'), arKey('مغاغة'));
  assert.equal(arCore('مركز منيا القمح'), arKey('منيا القمح'));
  assert.equal(arCore('محافظة الأقصر'), arCore('مدينة الأقصر'));
  assert.equal(arCore('مدينةطنطا'), arKey('طنطا'));
  // A name that is only the unit word stays as it is.
  assert.equal(arCore('مركز'), arKey('مركز'));
});

test('districtType reads the first word', () => {
  assert.equal(districtType('مركز طنطا'), 'markaz');
  assert.equal(districtType('قسم أول الرمل'), 'qism');
  assert.equal(districtType('مدينة المنيا الجديدة'), 'new-city');
  assert.equal(districtType('خارج الزمام'), 'outside');
  assert.equal(districtType('مصرالقديمة'), 'other');
});

test('latKey compares Latin spellings without marks and articles', () => {
  assert.equal(latKey('Al-Rawda'), latKey('Ar Rawḑa'.replace('Ar ', 'ar ')));
  assert.equal(latKey('El-Ma\'raka'), 'maraka');
  assert.equal(latKey('Ţanţā'), 'tanta');
  assert.equal(latKey('Al'), 'al');
});

test('latinWords joins an article to its word', () => {
  assert.deepEqual(latinWords('Kafr ash Shaykh'), ['Kafr', 'ash Shaykh']);
  assert.deepEqual(latinWords('Minyat al Qamḩ'), ['Minyat', 'al Qamḩ']);
  assert.deepEqual(latinWords('Ţanţā'), ['Ţanţā']);
});

test('the romaniser spells only words it has seen twice', () => {
  const r = new Romaniser();
  r.learn('كفر الشيخ', 'Kafr ash Shaykh');
  r.learn('كفر الزيات', 'Kafr az Zayyāt');
  r.learn('عزبة الشيخ', '‘Izbat ash Shaykh');
  r.learn('عزبة الزيات', '‘Izbat az Zayyāt');
  assert.equal(r.romanise('كفر الزيات'), 'Kafr az Zayyāt');
  assert.equal(r.romanise('عزبة الشيخ (دمياط)'), '‘Izbat ash Shaykh');
  assert.equal(r.romanise('كفر دلهمو'), null);
  // A pair with a different number of words teaches nothing.
  r.learn('ميت غمر', 'Mit Ghamr City');
  assert.equal(r.romanise('ميت غمر'), null);
});

test('the romaniser does not use a spelling that is not the spelling of most cases', () => {
  const r = new Romaniser();
  r.learn('الروضة', 'Ar Rawḑah');
  r.learn('الروضة', 'Ar Rawḑah');
  r.learn('الروضة', 'El Roda');
  r.learn('الروضة', 'El Roda');
  assert.equal(r.romanise('الروضة'), null);
  r.learn('الروضة', 'Ar Rawḑah');
  assert.equal(r.romanise('الروضة'), 'Ar Rawḑah');
});

test('namesAHamlet reads the name itself', () => {
  assert.equal(namesAHamlet('عزبة الوالدة'), true);
  assert.equal(namesAHamlet('نجع حمادي'), true);
  assert.equal(namesAHamlet('طنطا'), false);
  assert.equal(namesAHamlet(undefined), false);
});

test('tidyOad repairs a word written twice and a capital inside a word', () => {
  assert.equal(tidyOad('Paris Paris'), 'Paris');
  assert.equal(tidyOad('Wadi Al-NatrUn'), 'Wadi Al-Natrun');
  assert.equal(tidyOad('DuqqI'), 'Duqqi');
  assert.equal(tidyOad("El-Ma'raka"), "El-Ma'raka");
  assert.equal(tidyOad('  Kafr   El-Shikh '), 'Kafr El-Shikh');
});

test('districtBase gives the name and the number of a district', () => {
  assert.deepEqual(districtBase('قسم أول أسيوط'), { core: arCore('أسيوط'), n: 1 });
  assert.deepEqual(districtBase('قسم ثان المنصورة'), { core: arCore('المنصورة'), n: 2 });
  assert.deepEqual(districtBase('مركز منيا القمح'), { core: arCore('منيا القمح'), n: undefined });
  assert.deepEqual(districtBase('قسم ثالث العريش'), { core: arCore('العريش'), n: 3 });
});

function spacer(): Spacer {
  const sp = new Spacer();
  // Each name is learned three times, as if three places had it.
  for (const n of ['كفر سعد', 'كفر الشيخ', 'أبو قير', 'أبو حماد', 'منشأة سعد', 'ميت عقبة', 'جزيرة الذهب', 'ميت غمر', 'بركة الحاج', 'عزبة الحاج', 'الشيخ زايد', 'نزلة الشيخ', 'كوم حمادة', 'عزبة راج']) {
    for (let i = 0; i < 3; i++) sp.learn(n);
  }
  return sp;
}

test('countWords leaves out articles, "and", and the words for a kind of unit', () => {
  assert.equal(countWords('Kafr Abu Saad'), 3);
  assert.equal(countWords('Birket El Haj'), 2);
  assert.equal(countWords('El-Sheikh Farag'), 2);
  assert.equal(countWords('Shanwayo wa Kafr El Badrana'), 3);
  assert.equal(countWords('Kesm Awal Assuit'), 1);
  assert.equal(countWords('Samalut'), 1);
});

test('the spacer puts spaces back when the words are known and the English name has the same words', () => {
  const sp = spacer();
  assert.equal(sp.space('كفرأبوسعد', 'Kafr Abu Saad'), 'كفر أبو سعد');
  assert.equal(sp.space('بركةالحاج', 'Birket El Haj'), 'بركة الحاج');
  assert.equal(sp.space('جزيرةميتعقبة', 'Geziret Mit Oqba'), 'جزيرة ميت عقبة');
  // The letters are those of the source: the hamza of "أبو" stays.
  assert.equal(sp.space('أبوحماد', 'Abu Hammad'), 'أبو حماد');
  // A unit word before the name does not count, in Arabic or in English.
  assert.equal(sp.space('مركز كفرالشيخ', 'Kafr El Sheikh'), 'مركز كفر الشيخ');
  assert.equal(sp.space('مركز كفرالشيخ', 'Markaz Kafr El Sheikh'), 'مركز كفر الشيخ');
});

test('the spacer takes one new word beside common words', () => {
  const sp = spacer();
  assert.equal(sp.space('كفرالبدرانة', 'Kafr El Badrana'), 'كفر البدرانة');
});

test('the spacer changes nothing when the result is not certain', () => {
  const sp = spacer();
  // One word in English: one word in Arabic.
  assert.equal(sp.space('كفرسعد', 'Kafrsaad'), null);
  // The cut follows the English name: two words there, two words here.
  assert.equal(sp.space('كفرأبوسعد', 'Kafr Abusaad'), 'كفر أبوسعد');
  // The words do not begin as the English words begin.
  assert.equal(sp.space('كفرأبوسعد', 'Mit Abu Saad'), null);
  // Two new words.
  assert.equal(sp.space('سندانهورطرخان', 'Sandanhur Tarkhan'), null);
  // A known word inside a new word is not cut off when the English word does not begin with it: "راج" in "فراج".
  assert.equal(sp.space('الشيخفراج', 'El-Sheikh Farag'), 'الشيخ فراج');
  // A name that has its spaces already, with a unit word that the English name spells.
  assert.equal(sp.space('كفر سعد', 'Kafr Saad'), null);
  assert.equal(sp.space('شياخة الوليدية البحرية', 'Shiakhet El-Walideya El-Bahareya'), null);
  // The article stays with its word: not "طرةال" and "أسمنت".
  assert.notEqual(sp.space('طرةالحاج', 'Tora El-Haj'), 'طرةال حاج');
});
