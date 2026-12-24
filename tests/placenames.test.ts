import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arAgree, arCore, arDistance, arKey, arLoose, arPlain, arSlip, arSpellsLatin, latFrame, latPlain, likeLabels, dropUnitWord, latinMayDecide, westernDigits, countWords, countriesNote, countryOfToday, districtBase, districtType, isTerritory, latKey, latinWords, latSkeleton, isCodeName, listAnd, listName, namesAHamlet, namesAUnit, pleiadesText, Romaniser, saysOneCountryOnly, Spacer, tidyOad, titleName, translatesNew, unitNameParts } from '../tools/ingest/lib/placenames.ts';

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

test('arLoose is the same with and without the article inside a name', () => {
  // An article that is joined to a preposition ("بالمشط") is not taken off: such a pair is joined by its Latin spelling.
  assert.notEqual(arLoose('بالمشط'), arLoose('بلمشط'));
  assert.equal(arLoose('كفر الغرين'), arLoose('كفر غرين'));
  assert.notEqual(arLoose('أرمنت'), arLoose('إسنا'));
});

test('unitNameParts gives the names inside the name of a unit', () => {
  // "X and its dependencies": the village is X.
  assert.ok(unitNameParts('ميت غمر وتوابعها').includes('ميت غمر'));
  // A whole name is always one of the parts.
  assert.ok(unitNameParts('كفر الشيخ').includes('كفر الشيخ'));
});

test('latSkeleton is the same for two spellings of one name, and differs for two names', () => {
  assert.equal(latSkeleton('Kafr Gharīn'), latSkeleton('Kafr Gharein'));
  assert.equal(latSkeleton('Bilmishţ'), latSkeleton('Bel-Masht'));
  assert.equal(latSkeleton('Shalātīn'), latSkeleton('Shalateen'));
  assert.equal(latSkeleton('‘Izbat al Qinn'), latSkeleton('Ezbet El Qunn'));
  assert.notEqual(latSkeleton('Hermonthis'), latSkeleton('Armant'));
  assert.notEqual(latSkeleton('Rosetta'), latSkeleton('Rashid'));
  assert.notEqual(latSkeleton('Luxor'), latSkeleton('Al-Uqsur'));
});

test('titleName is the title of an article without the words that tell two articles apart', () => {
  assert.equal(titleName('Armant, Egypt'), 'Armant');
  assert.equal(titleName('Abu Simbel (village)'), 'Abu Simbel');
  assert.equal(titleName('Sohag'), 'Sohag');
});

test('districtBase reads a number that is joined to the next word', () => {
  assert.equal(districtBase('ثانمدينةنصر').n, 2);
});

test('tidyOad repairs "MIt"', () => {
  assert.equal(tidyOad('MIt Ghamr'), 'Mit Ghamr');
});

test('listAnd joins a list as a reader says it', () => {
  assert.equal(listAnd([]), '');
  assert.equal(listAnd(['Egypt']), 'Egypt');
  assert.equal(listAnd(['Egypt', 'Sudan']), 'Egypt and Sudan');
  assert.equal(listAnd(['Libya', 'Egypt', 'Sudan']), 'Libya, Egypt and Sudan');
});

test('countryOfToday tells a country of today from a state of the past', () => {
  // The type ids were read from the stored copy of Wikidata: sovereign state, country, disputed territory, historical country.
  assert.equal(countryOfToday(['Q3624078', 'Q6256']), true);
  assert.equal(countryOfToday(['Q6256']), true);
  assert.equal(countryOfToday(['Q312461', 'Q15239622']), true);
  // "United Arab Republic": a sovereign state and a historical country.
  assert.equal(countryOfToday(['Q3024240', 'Q512187', 'Q3624078']), false);
  // "Khedivate of Egypt".
  assert.equal(countryOfToday(['Q3024240', 'Q3241965']), false);
  assert.equal(countryOfToday(['Q48349']), false);
  assert.equal(countryOfToday([]), false);
});

test('isTerritory is true for a disputed territory that is not a country', () => {
  assert.equal(isTerritory(['Q312461', 'Q15239622']), true);
  assert.equal(isTerritory(['Q3624078', 'Q15239622']), false);
  assert.equal(isTerritory(['Q6256']), false);
});

test('countriesNote says what the source says and no more', () => {
  assert.equal(countriesNote('Wikidata', ['Libya', 'Egypt', 'Sudan'], false), 'Wikidata names these countries for this place: Libya, Egypt and Sudan.');
  assert.equal(countriesNote('Wikidata', ['Bir Tawil', 'Egypt'], true), 'Wikidata names these countries and territories for this place: Bir Tawil and Egypt.');
});

test('saysOneCountryOnly finds a description that names one of the countries only', () => {
  assert.equal(saysOneCountryOnly('Mountain in Egypt', ['Libya', 'Egypt', 'Sudan']), true);
  assert.equal(saysOneCountryOnly('mountain in Egypt.', ['Libya', 'Egypt', 'Sudan']), true);
  assert.equal(saysOneCountryOnly('Mountain in Bir Tawil', ['Bir Tawil', 'Egypt']), true);
  assert.equal(saysOneCountryOnly('Occasionally dry riverbed in the Negev Desert and the Sinai Peninsula', ['Israel', 'Egypt']), false);
  assert.equal(saysOneCountryOnly('Region along the Nile river, which is located in northern Sudan and southern Egypt', ['Egypt', 'Sudan']), false);
});

test('westernDigits writes Arabic-Indic and Persian digits as Western digits', () => {
  assert.equal(westernDigits('عزبة الإسماعيلية ٤'), 'عزبة الإسماعيلية 4');
  assert.equal(westernDigits('قرية ۱۲'), 'قرية 12');
  assert.equal(westernDigits('Bir 5'), 'Bir 5');
});

test('a number is a part of a name: a numbered name is not the name without the number', () => {
  assert.equal(arKey('عزبة الإسماعيلية ٤'), arKey('عزبة الإسماعيلية 4'));
  assert.notEqual(arKey('عزبة الإسماعيلية ٤'), arKey('عزبة الإسماعيلية ٣'));
  assert.notEqual(arCore('عزبة الإسماعيلية ٤'), arCore('عزبة الإسماعيلية'));
  assert.equal(arAgree(['بئر 5'], ['بئر ٥']), true);
  assert.equal(arAgree(['بئر 5'], ['بئر 3']), false);
  assert.equal(arAgree(['بئر 5'], ['بئر']), false);
});

test('arAgree: two lists of Arabic names agree when one name of each is the same name', () => {
  assert.equal(arAgree(['الإسكندرية'], ['اسكندرية']), true);
  assert.equal(arAgree(['كفر الشيخ', 'دمرو'], ['دمرو']), true);
  // One letter is another name: ʿUmar and ʿAmr, Hasan and Husayn.
  assert.equal(arAgree(['عزبة حسين عمر'], ['عزبة حسين عمرو']), false);
  assert.equal(arAgree(['حسن'], ['حسين']), false);
  assert.equal(arAgree(['سرس الليان'], ['سرس الليانة']), false);
  assert.equal(arAgree([], ['حسين']), false);
});

test('latinMayDecide: the consonants of the Latin spelling decide only when one side has no Arabic name', () => {
  assert.equal(latinMayDecide(['حسن'], ['حسين']), false);
  assert.equal(latinMayDecide([], ['حسين']), true);
  assert.equal(latinMayDecide(['حسن'], []), true);
  assert.equal(latinMayDecide([], []), true);
});

test('unitNameParts gives the name before a dash, which the list uses for a second name', () => {
  assert.ok(unitNameParts('حسن - حسن ايات').includes('حسن'));
  // The whole name still comes first.
  assert.notEqual(unitNameParts('حسن - حسن ايات')[0], 'حسن');
  assert.deepEqual(unitNameParts('دمرو'), ['دمرو']);
});

test('dropUnitWord drops the word for the unit where a name remains', () => {
  assert.equal(dropUnitWord('Madinet El Ayyat', 'مدينة العياط'), 'El Ayyat');
  assert.equal(dropUnitWord('Qism El-Khusus', 'قسم الخصوص'), 'El-Khusus');
  assert.equal(dropUnitWord('Hayy al-Kawthar', 'حى الكوثر'), 'al-Kawthar');
  // A section that bears a number keeps the word: "Qism Awwal" is "the first section".
  assert.equal(dropUnitWord('Qism Awwal', 'قسم أول'), 'Qism Awwal');
  // The Arabic name does not begin with the word: nothing is dropped.
  assert.equal(dropUnitWord('Madinet Nasr', 'نصر'), 'Madinet Nasr');
  assert.equal(dropUnitWord('El Ayyat', 'مدينة العياط'), 'El Ayyat');
});

test('arSpellsLatin: an Arabic name spells a Latin name when the consonants are the same, in order', () => {
  assert.equal(arSpellsLatin('كفر دنوهيا', 'Kafr Dunūhyā'), true);
  assert.equal(arSpellsLatin('عزبة حسين عمر', '‘Izbat Ḩusayn ‘Umar'), true);
  assert.equal(arSpellsLatin('كفر الشيخ', 'Kafr ash Shaykh'), true);
  assert.equal(arSpellsLatin('بركة السبع', 'Birkat as Sab‘'), true);
  assert.equal(arSpellsLatin('عزبة عادل عبد العال', '‘Izbat ‘Ādil ‘Abd al ‘Āl'), true);
  assert.equal(arSpellsLatin('سيدي عبدالرحمن', 'Sīdī ‘Abd ar Raḩmān'), true);
  assert.equal(arSpellsLatin('عزبة إسحاق', '‘Izbat Isḩāq'), true);
  assert.equal(arSpellsLatin('أولاد إلياس', 'Awlād Ilyās'), true);
  assert.equal(arSpellsLatin('عزبة أبو ذكري', '‘Izbat Abū Zikrī'), true);
  assert.equal(arSpellsLatin('العلاقمة', 'Al ‘Alāqimah'), true);
});

test('arSpellsLatin says no for a slip of the keyboard and for another name', () => {
  assert.equal(arSpellsLatin('طفر دنوهيا', 'Kafr Dunūhyā'), false);
  assert.equal(arSpellsLatin('كقر إبري', 'Kafr Ibrī'), false);
  assert.equal(arSpellsLatin('شبرا بناص', 'Shubrā Nabāş'), false);
  assert.equal(arSpellsLatin('كفرشرنجا', 'Kafr Sarnajā'), false);
  assert.equal(arSpellsLatin('القراقة', 'Al Qarāqrah'), false);
  assert.equal(arSpellsLatin('دنازة', 'Ar Rawḑah'), false);
  assert.equal(arSpellsLatin('مصر الجديدة', 'Heliopolis'), false);
});

test('arSpellsLatin does not judge a name with a number', () => {
  assert.equal(arSpellsLatin('عزبة الإسماعيلية ٤', 'Izbat al Ismā‘īlīyah Arba‘ah'), true);
});

test('arSlip: one or two letters of difference, and not the same name', () => {
  assert.equal(arSlip('طفر دنوهيا', 'كفر دنوهيا'), true);
  assert.equal(arSlip('شبرا بناص', 'شبرا نباص'), true);
  assert.equal(arSlip('كفرشرنجا', 'كفر سرنجا'), true);
  assert.equal(arSlip('كفر دنوهيا', 'كفر دنوهيا'), false);
  assert.equal(arSlip('دنازة', 'الروضة'), false);
  assert.equal(arSlip('مكين', 'نزلة مكين'), false);
  // A short name is not judged.
  assert.equal(arSlip('حسن', 'حسين'), false);
});

test('arDistance counts the letters that two Arabic names differ in', () => {
  assert.equal(arDistance('النصرية', 'الناصرية'), 1);
  assert.equal(arDistance('طوخ الأقلام', 'طوخ الأقالم'), 1);
  assert.equal(arDistance('حسن', 'حسين'), 1);
  assert.equal(arDistance('الكلح شرق', 'الكلح غرب'), 2);
  assert.equal(arDistance('كفر الشيخ', 'كفرالشيخ'), 0);
});

test('latFrame keeps the letter y, which the skeleton drops', () => {
  assert.equal(latSkeleton('Galya'), 'gl');
  assert.equal(latFrame('Galya'), 'gly');
  assert.equal(latFrame('Jāliyah'), 'gly');
  assert.equal(latFrame('An Nihāyah'), latFrame('Al-Nihaya'));
  assert.equal(latFrame('Al Kuddāyah'), latFrame('Al-Kadaya'));
  assert.notEqual(latFrame('Shaykh'), latFrame('Sheikh'));
});

test('latPlain is one spelling for two romanisations, and it keeps the vowels', () => {
  assert.equal(latPlain('Tāsā'), latPlain('Tasa'));
  assert.equal(latPlain('Al ‘Aţţārah'), latPlain('El-Attara'));
  assert.equal(latPlain('Sīlah'), latPlain('Sila'));
  assert.equal(latPlain('Al Qashshīsh'), latPlain('Al-Qashish'));
  assert.equal(latPlain('Al ‘Azīzīyah'), latPlain('El-Aziziya'));
  assert.notEqual(latPlain('Hasan'), latPlain('Husayn'));
  assert.notEqual(latPlain('Umar'), latPlain('Amr'));
  // The h of "kh" and "sh" is a part of the letter.
  assert.equal(latPlain('Shaykh'), 'shaykh');
});

test('likeLabels: the names of two neighbours are alike', () => {
  // The Arabic names agree.
  assert.equal(likeLabels('Imbaba', ['إمبابة'], 'Imbabah', ['إمبابة']), true);
  // One has no Arabic name: the consonants of the labels.
  assert.equal(likeLabels('Tuţūn', [], 'Tatoun', ['تطون']), true);
  assert.equal(likeLabels('Al ‘Azīzīyah', [], 'El-Aziziya', ['العزيزية']), true);
  assert.equal(likeLabels('Ihwah', [], 'Ahwa', ['إهوه']), true);
  assert.equal(likeLabels('Kafr Sa‘d', [], 'Kafr Hasan', ['كفر حسن']), false);
  // Both have one: the same consonants and one or two letters of difference, or one spelling.
  assert.equal(likeLabels('An Nāşirīyah', ['الناصرية'], 'Al-Nasseriya', ['النصرية']), true);
  assert.equal(likeLabels('Mokattam', ['هضبة المقطم'], 'Al Mokattam', ['المقطم']), true);
  assert.equal(likeLabels('Izbat Imām', ['عزبة إمام'], 'Izbat al Mā’ah', ['عزبة المائة']), false);
  assert.equal(likeLabels('Al-Kalh Sharq', ['الكلح شرق'], 'Al-Kalh Gharb', ['الكلح غرب']), false);
  // A number is a part of a name.
  assert.equal(likeLabels('Abis 3', ['أبيس 3'], 'Abis 4', ['أبيس 4']), false);
});

test('unitNameParts reads the note "and it includes" also when the list writes it with no spaces', () => {
  assert.ok(unitNameParts('الزعفرانةوتشملالأديرة').some((p) => arKey(p) === arKey('الزعفرانة')));
  assert.ok(unitNameParts('النزلة وتشمل الربع').some((p) => arKey(p) === arKey('النزلة')));
});

test('isCodeName: a number, a letter with a number, or "Unknown" is not a name', () => {
  for (const code of ['1', '73', 'B1', 'c2', '12a', 'Unknown', ' unknown ']) assert.equal(isCodeName(code), true, code);
  for (const name of ['Izbat Raqm 56', 'Abis 7', 'Bir Unknown', 'Tanta', '6th of October']) assert.equal(isCodeName(name), false, name);
});

test('listName takes the notes of the administrative list out of a name, in both languages', () => {
  // "it includes …", with the mark, with "and", and with no spaces
  assert.deepEqual(listName('Nesha_Tashmal Kafr El-Bashabsha', 'نشا_تشمل كفر البشابشة'), { en: 'Nesha', ar: 'نشا' });
  assert.deepEqual(listName("Al-Za'farana wa Tashmal Al-Adira", 'الزعفرانةوتشملالأديرة'), { en: "Al-Za'farana", ar: 'الزعفرانة' });
  // "formerly …"
  assert.deepEqual(listName('El-Basatin - El-Awamer Sabeqan', 'البساتين - العوامر سابقا'), { en: 'El-Basatin', ar: 'البساتين' });
  // "… and its suburbs", "…, the seat of the markaz"
  assert.deepEqual(listName('Madinet El Hammam wa Dawahiha', 'مدينة الحمام وضواحيها'), { en: 'Madinet El Hammam', ar: 'مدينة الحمام' });
  assert.deepEqual(listName('Mahallat Damana - Maqar El Markaz', 'محله دمنه - مقر المركز'), { en: 'Mahallat Damana', ar: 'محله دمنه' });
  // "_" between numbers, and between two names that both stay
  assert.deepEqual(listName('Abis 7_8_9_10', 'ابيس 7_8_9_10'), { en: 'Abis 7-8-9-10', ar: 'ابيس 7-8-9-10' });
  assert.deepEqual(listName("Al-Rob'_Souq al-Talat", 'الربع_سوق التلات'), { en: "Al-Rob' - Souq al-Talat", ar: 'الربع - سوق التلات' });
  // A name with no note stays as it is.
  assert.deepEqual(listName('Kafr El-Sheikh', 'كفر الشيخ'), { en: 'Kafr El-Sheikh', ar: 'كفر الشيخ' });
});

test('namesAUnit: a name that calls the place a markaz, a qism or a governorate', () => {
  for (const name of ['مركز بيلا', 'قسم المنشية', 'محافظة الفيوم', 'Markaz Dikirnis', 'Qism al Laban']) assert.equal(namesAUnit(name), true, name);
  // The word inside a name, a longer word, and the word alone are not such a name.
  for (const name of ['منشأة المركز', 'المركز', 'مركز', 'قسمة', 'Marka', 'Tanta']) assert.equal(namesAUnit(name), false, name);
});

test('translatesNew: the English name "New X" and the name of the list', () => {
  assert.equal(translatesNew('New Aswan', 'Aswan El Gedida'), true);
  assert.equal(translatesNew('New Beni Suef', 'Bani Suef al-Gadida'), true);
  assert.equal(translatesNew('Newtown', 'Aswan El Gedida'), false);
  assert.equal(translatesNew('Aswan', 'Aswan El Gedida'), false);
  assert.equal(translatesNew('New Aswan', 'Aswan'), false);
  assert.equal(translatesNew('New Valley', 'El Gedida'), false);
});

test('pleiadesText: marks of doubt, letters in brackets and abbreviations of the atlas', () => {
  // Letters in brackets inside a word: the longer of the two readings.
  assert.equal(pleiadesText('Ch(e)imo', ['station']), 'Cheimo');
  assert.equal(pleiadesText('(P)Teme', ['settlement']), 'Pteme');
  assert.equal(pleiadesText('Talei(this)', ['settlement']), 'Taleithis');
  assert.equal(pleiadesText('Esou/Is(s)ou', ['settlement']), 'Esou/Issou');
  // A reading whose end is lost is left out; a mark of doubt is no part of a name.
  assert.equal(pleiadesText('*Thenete/Ten(...)', ['settlement']), 'Thenete');
  assert.equal(pleiadesText('Mareia?/Philoxenite', ['settlement']), 'Mareia/Philoxenite');
  assert.equal(pleiadesText('Didymai? (islands)', ['island']), 'Didymai (islands)');
  // A bracket that the source closes stays closed; one that it does not close is cut.
  assert.equal(pleiadesText('Zygris (Zawiet el-Chammas?)', ['station']), 'Zygris (Zawiet el-Chammas)');
  assert.equal(pleiadesText('Zygris (Zawiet', ['station']), 'Zygris');
  // An abbreviation is written out only where the type of the place says the same thing.
  assert.equal(pleiadesText('Syna M.', ['mountain']), 'Syna Mons');
  assert.equal(pleiadesText('Syna M.', ['settlement']), 'Syna M.');
  assert.equal(pleiadesText('Zephyrion Pr.', ['cape']), 'Zephyrion Promontorium');
  assert.equal(pleiadesText('Apa Abraham, Mon.', ['church']), 'Apa Abraham (monastery)');
  // A plain title is not touched.
  assert.equal(pleiadesText('Moeris (lake)', ['lake']), 'Moeris (lake)');
});
