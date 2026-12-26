// The hard block. The list is islam.museum's, with the names in the other languages of the museums. These tests show that
// every written form is caught, that the words which only look like a name are not, and that no name is ever printed.
// This file is exempt from the block (tools/check/hard-block.ts), with the file of the patterns, and no other is.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { blockedIn, SAFETY_EXEMPT, safetyProblems, stringsOf, textOfBytes } from '../tools/check/hard-block.ts';
import { BLOCKED, findBlocked, findBlockedTitle, NON_MATCHES, REVIEWED, withoutReviewed } from '../tools/safety/blocked.ts';
import { lineAt, normalise, readings } from '../tools/safety/normalise.ts';

const number = (label: string) => BLOCKED.findIndex((b) => b.label === label) + 1 || assert.fail('a test names an entry that the list does not have');
const entries = (text: string) => findBlocked(text).map((h) => h.entry);

test('the lists are present, and an entry keeps its number', () => {
  assert.equal(BLOCKED.length, 82);
  // Nobody adds a non-match but the founder. Each one has a test below, in both directions.
  assert.equal(NON_MATCHES.length, 19);
  assert.equal(new Set(BLOCKED.map((b) => b.label)).size, BLOCKED.length);
  assert.deepEqual(['ISIL', 'Taliban', 'al-Manar TV'].map(number), [1, 23, 82]);
});

test('the normal form: accents, Turkish i, vowel marks, letter forms, separators, percent-encoding', () => {
  const n = (s: string) => normalise(s).text;
  assert.equal(n('IŞIK İzmir ılık Çağ'), 'isik izmir ilik cag');
  assert.equal(n('État—d_un/mot  à\u00a0mot'), 'etat d un mot a mot');
  assert.equal(n('a\u200cb a\u200bb'), 'a b a b');
  assert.equal(normalise('a\u200bb', { join: true }).text, 'ab');
  assert.equal(n('one.two. Three. 4.5'), 'one two. three. 4.5');
  assert.equal(n('ﬁn ﷲ'), 'fin الله');
  assert.equal(n('مَدْرَسَةٌ'), n('مدرسه'));
  assert.equal(n('أإآٱا'), 'ااااا');
  assert.equal(n('كتـــاب'), n('کتاب'));
  assert.equal(n('يىی'), 'ييي');
  assert.equal(n('caf%C3%A9'), 'cafe');
  assert.equal(n('caf%25C3%25A9'), 'cafe');
  assert.equal(n('100% cotton'), '100% cotton');
  assert.doesNotThrow(() => n('%D8 %ZZ %'));
  // A line break is a space; an empty line ends the paragraph.
  assert.equal(n('one\ntwo\n\nthree'), 'one two\nthree');
  assert.equal(readings('plain words').length, 1);
  assert.equal(readings("Qa'ida").length, 2);
  // Every character knows its place in the source.
  const source = 'x\n\u064b caf%C3%A9 İ-ﷲ';
  for (const join of [false, true]) {
    const r = normalise(source, { join });
    assert.equal(r.at.length, r.text.length);
    assert.equal(r.cased.length, r.text.length);
    assert.equal(source.slice(r.at[r.text.indexOf('cafe')]).startsWith('caf'), true);
  }
  assert.equal(lineAt('a\nb\nc', 4), 3);
  assert.equal(lineAt('a\nb\nc', 0), 1);
});

/** Eight entries and more, each written in every way that a museum's files write a name. */
const FORMS: Record<string, { id: string; address: string; percent: string; marks: string; split: string; tr: string; id_: string; fr: string; ur: string; fa: string }> = {
  ISIL: { id: 'islamic-state', address: 'https://example.org/wiki/Islamic_State', percent: encodeURIComponent('داعش'), marks: 'دَاعِش', split: 'the Islamic\nState', tr: 'IŞİD', id_: 'Negara Islam Irak dan Suriah', fr: "l'État islamique", ur: 'تنظیم دولتِ اسلامیہ', fa: 'دولت اسلامی عراق و شام' },
  'al-Qaida': { id: 'al-qaeda', address: 'https://example.org/Al_Qaida', percent: encodeURIComponent('تنظيم القاعدة'), marks: 'تَنْظِيمُ القَاعِدَة', split: 'al-\nQaeda', tr: "El-Kaide'nin", id_: 'Al-Qaidah', fr: "d'Al-Qaïda", ur: 'القاعدہ', fa: 'شبکهٔ القاعده' },
  'Boko Haram': { id: 'boko-haram', address: 'https://example.org/Boko_Haram', percent: encodeURIComponent('بوكو حرام'), marks: 'بُوكو حَرَام', split: 'Boko\nHaram', tr: "Boko Haram'ın", id_: 'kelompok Boko Haram', fr: 'le groupe Boko Haram', ur: 'بوکو حرام', fa: 'بوکوحرام' },
  'al-Shabaab': { id: 'al-shabaab', address: 'https://example.org/Al-Shabaab_(group)', percent: encodeURIComponent('حركة الشباب المجاهدين'), marks: 'حَرَكَة الشَّبَاب المُجَاهِدِين', split: 'al-\nShabaab', tr: 'Eş-Şebab', id_: 'gerakan Al-Shabab', fr: 'les chebabs', ur: 'صومالی تنظیم الشباب', fa: 'گروه الشباب' },
  'al-Nusra': { id: 'jabhat-al-nusra', address: 'https://example.org/Jabhat_al-Nusra', percent: encodeURIComponent('جبهة النصرة'), marks: 'جَبْهَةُ النُّصْرَة', split: 'Jabhat\nal-Nusra', tr: 'Nusra Cephesi', id_: 'Front Al-Nusra', fr: 'le Front al-Nosra', ur: 'النصرہ فرنٹ', fa: 'جبهه النصره' },
  HTS: { id: 'hayat-tahrir-al-sham', address: 'https://example.org/Hay%27at_Tahrir_al-Sham', percent: encodeURIComponent('هيئة تحرير الشام'), marks: 'هَيْئَة تَحْرِير الشَّام', split: "Hay'at Tahrir\nal-Sham", tr: 'Heyet Tahrir eş-Şam', id_: 'Hayat Tahrir asy-Syam', fr: 'Hayat Tahrir al-Cham', ur: 'ہیئت تحریر الشام', fa: 'هیئت تحریر الشام' },
  Hezbollah: { id: 'hizb-e-x-hezbollah', address: 'https://example.org/Hezbollah_flag.svg', percent: encodeURIComponent('حزب الله اللبناني'), marks: 'حِزْبُ اللهِ اللُّبْنَانِي', split: 'Hezbol-\nlah', tr: 'Hizbullah', id_: 'Hizbullah Lebanon', fr: 'le Hezbollah', ur: 'لبنانی تنظیم حزب اللہ', fa: 'حزب‌الله لبنان' },
  Taliban: { id: 'taliban', address: 'https://example.org/The_Taliban', percent: encodeURIComponent('حركة طالبان'), marks: 'حَرَكَة طَالِبَان', split: 'Tali-\nban', tr: "Taliban'ın", id_: 'rezim Taliban', fr: 'les talibans', ur: 'افغان طالبان', fa: 'گروه طالبان' },
  'Lashkar-e-Taiba': { id: 'lashkar-e-taiba', address: 'https://example.org/Lashkar-e-Taiba', percent: encodeURIComponent('لشکر طیبہ'), marks: 'لَشْكَر طَيْبَة', split: 'Lashkar-e-\nTaiba', tr: 'Leşker-i Tayyibe', id_: 'Laskar-e-Taiba', fr: 'Lashkar-e-Toiba', ur: 'لشکرِ طیبہ', fa: 'لشکر طیبه' },
  Houthis: { id: 'ansar-allah', address: 'https://example.org/Ansar_Allah', percent: encodeURIComponent('الحوثيون'), marks: 'الحُوثِيُّون', split: 'Ansar\nAllah', tr: 'Husiler', id_: 'milisi Houthi', fr: 'les Houthis', ur: 'حوثیوں', fa: 'حوثی‌ها' },
  IRGC: { id: 'revolutionary-guard', address: 'https://example.org/Islamic_Revolutionary_Guard_Corps', percent: encodeURIComponent('الحرس الثوري'), marks: 'الحَرَس الثَّوْرِيّ', split: 'Revolutionary\nGuards', tr: 'Devrim Muhafızları', id_: 'Garda Revolusi', fr: 'les Gardiens de la révolution', ur: 'سپاہِ پاسداران', fa: 'سپاه پاسداران' },
  'al-Manar TV': { id: 'al-manar-tv', address: 'https://www.almanar.com/page', percent: encodeURIComponent('قناة المنار'), marks: 'قَنَاة المَنَار', split: 'al-Manar\nTV', tr: 'El-Menar TV', id_: 'televisi Al-Manar', fr: 'la chaîne Al-Manar', ur: 'المنار ٹی وی', fa: 'شبکه المنار' },
};
for (const [label, forms] of Object.entries(FORMS)) {
  test(`entry ${number(label)}: an id, an address, percent-encoding, vowel marks, two lines, and five languages`, () => {
    for (const [form, text] of Object.entries(forms)) {
      assert.ok(entries(text).includes(number(label)), `the form "${form}"`);
      assert.ok(entries(`${form.length} ${text}, 2014`).includes(number(label)), `the form "${form}" in a sentence`);
    }
  });
}

test('every entry is found by at least one name in Latin letters or as an acronym, and most in Arabic script', () => {
  // One plain name for each entry, in its order: a pattern with a mistake finds nothing.
  const names = ['ISIS', 'ISWAP', 'al-Qaeda', 'AQAP', 'AQIM', 'AQIS', 'Tehrik-i-Taliban Pakistan', "Jama'at Nusrat al-Islam wal-Muslimin", 'Groupe islamique armé', 'HASAM', 'MUJAO', 'Boko Haram', 'Abu Sayyaf', 'al-Shabaab', 'Nusra Front',
    "Hay'at Tahrir al-Sham", 'Hurras al-Din', 'Hamas', 'Izz ad-Din al-Qassam Brigades', 'Hizballah', "Kata'ib Hezbollah", 'Harakat al-Nujaba', 'the Taliban', 'Lashkar-e-Tayyiba', 'Lashkar-e-Jhangvi', 'Jaish-e-Mohammed', 'Haqqani Network',
    'Harkat-ul-Mujahideen', 'Hizbul Mujahideen', 'Indian Mujahideen', 'Jemaah Islamiyah', 'Jemaah Anshorut Tauhid', "Jama'atul Mujahideen Bangladesh", 'Ansar al-Sharia', 'Ansarullah Bangla Team', 'Ansaru', 'Ansar Bayt al-Maqdis', 'Asbat al-Ansar',
    'Palestinian Islamic Jihad', 'Abdullah Azzam Brigades', 'al-Ashtar Brigades', "Al-Aqsa Martyrs' Brigades", 'al-Mourabitoun', "al-Muwaqi'un bil Dima", "al-Gama'a al-Islamiyya", 'al-Ittihad al-Islamiya', 'Caucasus Emirate', 'Egyptian Islamic Jihad',
    'Islamic Jihad Group', 'Islamic Jihad Union', 'Eastern Turkistan Islamic Movement', 'Turkistan Islamic Party', 'Fatemiyoun', 'Macina Liberation Front', 'Harakat al-Sabireen', 'Hezb-e Islami Gulbuddin', 'International Relief Fund for the Afflicted and Needy',
    'Islamic Movement of Uzbekistan', 'Islamic Army of Aden', 'Jaysh al-Muhajirin wal-Ansar', 'Jund al-Aqsa', 'Jund al-Khalifa', 'Ummah Tameer-e-Nau', 'Lebanese Muslim Brotherhood', 'Ansarallah', 'IRGC', 'Hizb ut-Tahrir', 'Ansar al-Islam', 'Ansar Dine',
    'Sudanese Muslim Brotherhood', 'Amaq', 'Rumiyah', 'Dabiq magazine', 'as-Sahab', 'al-Malahem', 'az-Zallaqa', 'al-Kataib Media', 'al-Furqan Media', 'al-Hayat Media', "I'tisam Media", 'al-Aqsa TV', 'al-Manar TV'];
  assert.equal(names.length, BLOCKED.length);
  names.forEach((name, i) => assert.ok(entries(name).includes(i + 1), `entry ${i + 1}`));
});

test('the usual names in the other languages, one or more for each group that has one', () => {
  for (const [label, all] of Object.entries({
    TTP: ['تحریکِ طالبان پاکستان'], GIA: ['Silahlı İslami Grup', 'Kelompok Islam Bersenjata', 'الجماعة الإسلامية المسلحة', 'armed-islamic-group'],
    JNIM: ["Groupe de soutien à l'islam et aux musulmans", 'GSIM', "İslam ve Müslümanlara Destek"], 'Qassam Brigades': ['Kassam Tugayları', 'Brigades al-Qassam', 'Brigade Al-Qassam', 'القسام بریگیڈز', 'گردان‌های قسام'],
    'al-Aqsa Martyrs Brigades': ["Brigades des martyrs d'Al-Aqsa", 'الاقصیٰ شہداء بریگیڈ'], 'Haqqani network': ['Hakkani ağı', 'réseau Haqqani', 'jaringan Haqqani', 'حقانی نیٹ ورک', 'شبکه حقانی'],
    'Palestinian Islamic Jihad': ['Filistin İslami Cihad', 'Jihad islamique palestinien', 'Jihad Islam Palestina', 'فلسطینی اسلامی جہاد', 'سرايا القدس'], 'Hizb ut-Tahrir': ['Hizbut Tahrir Indonesia', "Hizb-ut Tahrir'in", 'حزب التحریر'],
    'Hizbul Mujahideen': ['حزب المجاہدین'], 'Lebanese Muslim Brotherhood': ['Frères musulmans libanais'], 'Turkistan Islamic Party': ['Türkistan İslam Partisi', 'ترکستان اسلامی پارٹی'], Fatemiyoun: ['لشکر فاطمیون'], Amaq: ['وكالة أعماق', "l'agence Amaq", 'Amak Ajansı'],
    'Jaish-e-Mohammed': ['جیشِ محمد', 'Ceyş-i Muhammed'], 'Dabiq (magazine)': ['*Dabiq*', 'مجلة دابق', 'majalah Dabiq'],
  })) for (const text of all) assert.ok(entries(text).includes(number(label)), `entry ${number(label)}, form ${all.indexOf(text) + 1}`);
});

test('a dotted or spaced acronym, and a name inside prefixes and suffixes of its language', () => {
  for (const [i, text] of ['I.S.I.S.', 'the I S I S flag', 'وداعش', 'لداعش', 'بالحوثيين', 'Ha\u200bmas', "Hamas's", 'Hamas’ın', '*Hamas*', '"Hamas"', '//hamas.example.org/'].entries()) assert.ok(entries(text).length > 0, `form ${i + 1}`);
});

test('words that only look like a name are not caught', () => {
  for (const text of [
    'Isis, the wife of Osiris and mother of Horus, was worshipped at Philae.', 'The Temple of Isis stands on the island of Agilkia.', 'temple-of-isis', 'https://example.org/Temple_of_Isis',
    'The battle of Marj Dabiq in 1516 ended Mamluk rule in Syria.', 'Marj_Dabiq', 'marj-dabiq', 'معركة مرج دابق', 'مَرْج دابِق', 'Mercidabık', 'Dabiq is a town north of Aleppo.',
    'The Fatimid state moved its capital to Cairo in 973.', 'Rashid Rida published the journal al-Manar in Cairo.', 'Tafsir al-Manar', 'تفسير المنار', 'An armed group attacked visitors at Luxor in 1997.',
    'The Muhamasheen are a community of Yemen.', 'the Muhamasheen', 'المهمشون', 'a crisis', 'CRISIS', 'The crisis of 1840', 'the oasis is large', 'basis-in-fact',
    'an Islamic state', 'It was an Islamic state in the ninth century.', 'Islamic states of the Middle Ages', 'un État islamique', 'un état islamique', 'bir İslam devleti', 'sebuah negara Islam', 'اسلامی ریاست', 'دولة إسلامية', 'دولت اسلامی',
    // "Students", in Urdu, Pashto, Persian and Arabic.
    'طالبان', 'طالبانِ علم', 'طالبان علم', 'طلبہ', 'د مدرسې طالبان', 'دانشجویان و طالبان', 'طالبان العلم', 'طلاب',
    'Hamasa', 'Hamasah', 'the Hamasa of Abu Tammam', 'ديوان الحماسة', 'حماسة', 'Ibn Hamas', 'ابن حماس',
    'Origins of the Islamic State', 'The Origins of the Islamic State, translated by Hitti', 'origins-of-the-islamic-state', 'the Islamic State of Afghanistan', 'Hudayr al-Kataʾib', "Hudayr al-Kata'ib",
    'المرابطون', 'Almoravids (al-Murābiṭūn)', 'الفاطميون', 'معركة الزلاقة', 'قاعدة العمود', 'القاعدة', 'Noorani Qaida', 'حزب الله هم الغالبون', 'الشباب', 'جيش محمد علي باشا', 'Fondation al-Furqan pour le patrimoine islamique', 'Al-Furqan Islamic Heritage Foundation',
    'Saladin prayed in al-Aqsa Mosque; the Church of the Martyrs',
  ]) assert.deepEqual(entries(text), [], text);
});

test('a name over two lines is caught at the line where it starts; two paragraphs are never read as one', () => {
  assert.deepEqual(blockedIn('content/en/a.md', 'First line.\nIt was Boko\nHaram that\ncame.'), [{ line: 2, entry: number('Boko Haram') }]);
  assert.deepEqual(blockedIn('content/en/a.md', 'It was Boko\n\nHaram that came.'), []);
  assert.deepEqual(blockedIn('workers/site/a.js', '// about Boko\n// Haram\n'), [{ line: 1, entry: number('Boko Haram') }]);
});

test('every string of a record is read, and two fields are never read as one', () => {
  const name = 'Boko Haram';
  const rec = { id: 'person/a', label: 'A', desc: 'B' };
  for (const with_ of [{ label: name }, { desc: name }, { names: [{ t: name, lang: 'en' }] }, { facts: [{ k: 'note', v: name }] }, { title: name }, { page: 'https://example.org/Boko_Haram' }, { credit: name }, { src: [{ id: 'source/x', url: 'https://example.org/boko%20haram' }] }, { x: { deep: [{ er: name }] } }, { id: 'topic/boko-haram' }]) {
    const text = `${JSON.stringify(rec)}\n${JSON.stringify({ ...rec, ...with_ })}\n`;
    assert.deepEqual(blockedIn('data/person/a.jsonl', text), [{ line: 2, entry: number(name) }], Object.keys(with_)[0]);
  }
  assert.deepEqual(blockedIn('data/person/a.jsonl', JSON.stringify({ label: 'Boko', desc: 'Haram' })), []);
  // A line that is no JSON is read as it stands, and an escape in a JSON file is read as its letter.
  assert.equal(blockedIn('data/person/a.jsonl', '{"label":"Boko Haram"').length, 1);
  assert.deepEqual(blockedIn('schema/a.json', '{\n"a": 1,\n"b": "\\u062f\\u0627\\u0639\\u0634"\n}').map((p) => p.entry), [number('ISIL')]);
  assert.deepEqual(blockedIn('schema/a.json', '{\n"b": "Boko\\nHaram"\n}'), [{ line: 2, entry: number(name) }]);
  assert.deepEqual(stringsOf({ a: ['b', { c: 'd' }], e: 1 }), ['a', 'b', 'c', 'd', 'e']);
});

test('every file that is text is read, whatever its folder and its extension; the bytes decide', () => {
  const files = ['museum.json', 'README.md', 'LICENSE', '.gitignore', 'data/person/a.jsonl', 'content/en/a.md', 'content/en/a.mdx', 'site/a.ts', 'site/a.tsx', 'site/site.webmanifest', 'site/a.vtt', 'site/a.srt', 'schema/a.json',
    'docs/a.md', 'changelog.d/a.md', 'workers/a.js', 'derived/coverage.json', 'derived/places.geojson', 'derived/a.ndjson', 'tools/a.py', 'tests/a.test.ts', 'tests/safety.test.ts', 'tools/safety/blocked.ts', '.github/workflows/a.yml', 'package.json'];
  for (const f of files) assert.equal(safetyProblems([f], () => 'x Boko Haram').length, 1, f);
  // Only the files of the engine that hold the list on purpose are exempt, and only where the engine is read: a museum has none.
  assert.deepEqual([...SAFETY_EXEMPT], ['tools/safety/blocked.ts', 'tests/safety.test.ts']);
  assert.equal(safetyProblems(files, () => 'x Boko Haram', SAFETY_EXEMPT).length, files.length - 2);
  const bytes = (s: string) => new TextEncoder().encode(s);
  assert.equal(textOfBytes(bytes('WEBVTT\n\nBoko')), 'WEBVTT\n\nBoko');
  assert.equal(textOfBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13])), undefined);
  assert.equal(textOfBytes(new Uint8Array([0xff, 0xfe, 0x42, 0, 0x6f, 0])), 'Bo');
  assert.equal(textOfBytes(new Uint8Array([0xfe, 0xff, 0, 0x42, 0, 0x6f])), 'Bo');
});

test('captions, lines of JSON under any name, and JSON under any name', () => {
  const n = number('Boko Haram');
  assert.deepEqual(blockedIn('site/a.vtt', 'WEBVTT\n\n00:01.000 --> 00:02.000\n<v Speaker>Boko\nHaram</v>'), [{ line: 4, entry: n }]);
  assert.deepEqual(blockedIn('site/a.srt', '1\r\n00:00:01,000 --> 00:00:02,000\r\nBo-\r\nko Haram\r\n'), [{ line: 3, entry: n }]);
  const escaped = '{"a":"\\u062f\\u0627\\u0639\\u0634"}';
  assert.deepEqual(blockedIn('derived/a.ndjson', `{"a":"x"}\n${escaped}\n`), [{ line: 2, entry: number('ISIL') }]);
  assert.deepEqual(blockedIn('derived/a', `{\n"b":1,\n"c":${escaped}\n}`).map((p) => p.entry), [number('ISIL')]);
  assert.deepEqual(blockedIn('derived/a.geojson', '{"features":[{"properties":{"name":"Boko\\nHaram"}}]}').map((p) => p.entry), [n]);
  assert.deepEqual(blockedIn('site/a.ts', "const a = '\\u062f\\u0627\\u0639\\u0634';").map((p) => p.entry), [number('ISIL')]);
});

/** Each row: the number of an entry, and texts that must be caught as that entry. */
const caught = (rows: Record<number, string[]>, what: string) => {
  for (const [entry, texts] of Object.entries(rows)) texts.forEach((text, i) => assert.ok(entries(text).includes(Number(entry)), `${what}: entry ${entry}, form ${i + 1}`));
};

test('the open ends are closed: words after a name do not free it', () => {
  caught({
    1: ['He said that the Islamic State in the city of Mosul fell.', 'the Islamic State is the group that', 'the Islamic State as a group', 'the Islamic State and its fighters', 'the Islamic State (group)', 'the Islamic State [sic]', 'the Islamic State of the early years', 'The origins of the Islamic State in Iraq', 'Origins of the Islamic State in Iraq', 'the Islamic State of Afghanistan Taliban'],
    3: ['The network (al-Qaida) and its money', 'The network (Al-Qaeda)', 'the group [al Qaida]', '(القاعدہ)'],
    18: ['the movement (Hamas) and'], 20: ['the party (Hezbollah) and'], 23: ['the movement (Taliban) and'], 21: ["Kata'ib Hizb Allah"],
  }, 'open ends');
});

test('an Arabic name after every joined particle, also where lam takes the alef of the article', () => {
  // Each name begins with the article. The particles: waw, fa, ba, kaf, lam, and two of them.
  const names: Record<number, string> = { 9: 'الجماعة الإسلامية المسلحة', 14: 'الشباب المجاهدين', 30: 'المجاهدين الهنود', 39: 'الجهاد الإسلامي في فلسطين', 44: 'الموقعون بالدماء', 45: 'الجماعة الإسلامية المصرية', 46: 'الاتحاد الإسلامي الصومالي', 48: 'الجهاد الإسلامي المصري',
    51: 'الحركة الإسلامية لتركستان الشرقية', 52: 'الحزب الإسلامي التركستاني', 57: 'الصندوق الدولي لإغاثة المنكوبين والمحتاجين', 58: 'الحركة الإسلامية الأوزبكية', 64: 'الإخوان المسلمين في لبنان', 65: 'الحوثيين', 66: 'الحرس الثوري', 70: 'الإخوان المسلمين في السودان' };
  for (const [entry, name] of Object.entries(names)) {
    const rest = name.slice(2);
    for (const p of ['', 'و', 'ف', 'ب', 'ك', 'وب', 'فب', 'وك']) assert.ok(entries(`قال ${p}${name} اليوم`).includes(Number(entry)), `entry ${entry} after "${p}"`);
    for (const p of ['لل', 'ولل', 'فلل']) assert.ok(entries(`قال ${p}${rest} اليوم`).includes(Number(entry)), `entry ${entry} after "${p}"`);
  }
  caught({ 1: ['لتنظيم الدولة', 'للدولة الإسلامية في العراق'], 13: ['لأبي سياف'], 18: ['لحركة حماس'] }, 'particles');
  // "To God" and "for the youth" are no names.
  for (const free of ['الحمد لله رب العالمين', 'للشباب', 'للقاعدة', 'للمرابطين', 'حزب لله']) assert.deepEqual(entries(free), [], free);
});

test('an address in Urdu, Persian or Arabic, percent-encoded', () => {
  const wiki = (lang: string, title: string) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;
  caught({
    1: [wiki('ar', 'الدولة الإسلامية (تنظيم)'), wiki('ur', 'دولت اسلامیہ')], 3: [wiki('ur', 'القاعدہ'), wiki('ar', 'القاعدة'), wiki('ar', 'القاعدة (تنظيم)'), wiki('fa', 'القاعده')], 7: [wiki('ur', 'تحریک طالبان پاکستان')], 14: [wiki('ar', 'الشباب (حركة)')],
    18: [wiki('ar', 'حماس'), wiki('ur', 'حماس'), 'https://ar.wikipedia.org/w/index.php?title=' + encodeURIComponent('حماس')], 20: [wiki('ar', 'حزب الله'), wiki('fa', 'حزب الله (لبنان)'), wiki('ur', 'حزب اللہ')], 23: [wiki('ar', 'طالبان'), wiki('ur', 'طالبان'), wiki('fa', 'طالبان (گروه)')],
    24: [wiki('ur', 'لشکر طیبہ')], 25: [wiki('ur', 'لشکر جھنگوی')], 26: [wiki('ur', 'جیش محمد'), wiki('ar', 'جيش محمد'), 'x جیشِ محمد y'], 29: [wiki('ur', 'حزب المجاہدین')], 65: [wiki('ar', 'أنصار الله (اليمن)'), wiki('ar', 'الحوثيون')], 72: [wiki('ar', 'رومية (مجلة)')], 73: [wiki('ar', 'دابق (مجلة)')],
    82: [wiki('ar', 'قناة المنار')],
  }, 'address');
  // The bare words stay free in prose and in a longer title.
  for (const free of ['طالبان', 'كان حماس الشباب كبيرا', 'حماس', wiki('ar', 'طالبان علم'), wiki('ar', 'المرابطون'), wiki('ar', 'الفاطميون'), wiki('ar', 'ديوان الحماسة'), wiki('ur', 'طالبان علم'), 'الطلاب/طالبان']) assert.deepEqual(entries(free), [], free);
});

test('a source whose title is exactly the article of an organisation is caught; the same words in prose are free', () => {
  const titles: Record<number, string[]> = { 1: ['الدولة الإسلامية'], 3: ['القاعدة', 'القاعدة (تنظيم)', 'القاعده'], 14: ['الشباب (حركة)'], 18: ['حماس', 'حماس (حركة)'], 20: ['حزب الله', 'حزب اللہ', 'حزب الله (لبنان)'], 23: ['طالبان', 'طالبان (گروه)'], 26: ['جيش محمد'], 65: ['أنصار الله (اليمن)'] };
  for (const [entry, all] of Object.entries(titles)) for (const title of all) {
    assert.ok(findBlockedTitle(title).some((h) => h.entry === Number(entry)), `entry ${entry}`);
    for (const value of [{ id: 'source/x', label: title }, { id: 'source/x', label: 'X', names: [{ t: title, lang: 'ar' }] }, { cites: [{ title, url: 'https://example.org/1' }] }]) {
      assert.deepEqual(blockedIn('data/source/a.jsonl', JSON.stringify(value)).map((p) => p.entry), [Number(entry)], `entry ${entry}`);
      assert.deepEqual(blockedIn('schema/sources.json', JSON.stringify(value, null, 1)).map((p) => p.entry), [Number(entry)], `entry ${entry}`);
    }
  }
  assert.deepEqual(blockedIn('data/topic/a.jsonl', JSON.stringify({ id: 'topic/x', label: 'X', desc: 'طالبان', names: [{ t: 'طالبان', lang: 'ur' }] })), []);
  assert.deepEqual(findBlockedTitle('ديوان حماس الشباب'), []);
});

test('the title of an article in Latin letters, with a qualifier in brackets', () => {
  caught({
    1: ['Islamic_State_(group)', 'https://en.wikipedia.org/wiki/Islamic_State'], 3: ['https://en.wikipedia.org/wiki/Al-Qaeda'], 11: ['MUJAO_(group)'], 14: ['Al-Shabaab_(militant_group)', 'Al-Shabab (militant group)', 'Al-Shabab_(jihadist_group)'], 18: ['https://en.wikipedia.org/wiki/Hamas', 'Hamas_(movement)'],
    20: ['https://en.wikipedia.org/wiki/Hezbollah', 'Hizbullah_(Lebanon)'], 23: ['https://en.wikipedia.org/wiki/Taliban'], 31: ['Jemaah_Islamiyah_(organisation)', "Jama'ah_Islamiyah_(Indonesia)", "Jama'ah Islamiyah (Southeast Asia)"], 36: ['Ansaru_(group)'], 43: ['Al-Mourabitoun_(militant_group)'], 65: ['Ansar_Allah_(Yemen)'],
    68: ['Ansar_al-Islam_(Iraq)'], 71: ['Amaq_(news_agency)', 'Amaq_News_Agency'], 72: ['Rumiyah_(magazine)', 'Rumiyya (magazine)'], 73: ['Dabiq_(magazine)', 'Dabiq (magazine)', 'https://en.wikipedia.org/wiki/Dabiq_(magazine)', '<i>Dabiq</i>', '<em class="t">Dabiq</em>'], 74: ['As-Sahab_(media)', 'As-Sahab'], 81: ['Al-Aqsa_(TV_channel) Al-Aqsa TV'],
  }, 'qualifier');
  assert.deepEqual(entries('Dabiq_(town)'), []);
});

test('an acronym in small letters, as a whole token of an id, a slug or an address', () => {
  const all: Record<number, string> = { 1: 'isil', 2: 'iswap', 4: 'aqap', 5: 'aqim', 6: 'aqis', 7: 'ttp', 8: 'jnim', 10: 'hasm', 11: 'mujao', 16: 'hts', 33: 'jmb', 39: 'pij', 48: 'eij', 51: 'etim', 66: 'irgc' };
  for (const [entry, a] of Object.entries(all)) {
    for (const text of [`topic/${a}`, `${a}-flag`, `flag-of-${a}`, `https://example.org/tag/${a}`, `https://example.org/${a}_attack.html`, `https://example.org/?q=${a}&n=1`, `https://${a}.example.org/`, `a_${a}_b`]) assert.ok(entries(text).includes(Number(entry)), `entry ${entry}: ${text.replace(a, '…')}`);
    assert.deepEqual(blockedIn('data/a.jsonl', JSON.stringify({ slug: a })).map((p) => p.entry), [Number(entry)], `entry ${entry}, a slug alone`);
    if (entry !== '66') assert.deepEqual(entries(`the ${a} was there`), [], `entry ${entry} in prose`);
  }
  caught({ 1: ['isis-attack', 'topic/isis', 'https://example.org/2015/isis-attacks-the-city', 'isid-lideri', 'deas-saldirisi', 'islamic-state-group'], 9: ['gia-algeria', 'topic/gia', 'groupe-gia'] }, 'slug');
  // Common words, and letters inside other words and sums.
  for (const free of ['dais-of-the-mosque', 'the-dais', 'citta-gia-romana', 'crisis-of-1840', 'http-server', 'basis_of_law', 'sha512-AbCttpQ==', 'photosynthesis/isisx', 'ahts-2']) assert.deepEqual(entries(free), [], free);
});

test('an ending of Turkish or Indonesian without an apostrophe, and an English plural', () => {
  const endings = ['in', 'i', 'lar', 'a', 'dan', 'la', 'li', 'nya', 'lah', 's'];
  const names: Record<number, string> = { 12: 'Boko Haram', 13: 'Ebu Seyyaf', 14: 'Al-Shabaab', 15: 'Nusra Front', 20: 'Hizbullah', 21: 'Kataib Hezbollah', 23: 'Taliban', 24: 'Lashkar-e-Taiba', 27: 'Haqqani Network', 31: 'Jemaah Islamiyah', 37: 'Ansar Bayt al-Maqdis', 47: 'Caucasus Emirate', 67: 'Hizbut Tahrir', 68: 'Ansar al-Islam' };
  for (const [entry, name] of Object.entries(names)) for (const e of endings) assert.ok(entries(`${name}${e} x`).includes(Number(entry)), `entry ${entry} with "${e}"`);
  caught({
    1: ['IŞİDin', 'IŞİDli', 'DEAŞlı', 'ISISnya'], 3: ['El Kaidenin', 'El-Kaideye', 'Elkaideden', 'El Kaideci', 'Al-Qaidanya', 'al-Qaidas'], 7: ['TTPnin'], 16: ['HTŞnin', 'HTSnin'], 18: ['Hamasın', 'Hamaslı', 'Hamastan', 'Hamasçı', 'Hamasnya', 'Hamaslah'], 20: ['Hizbullahın', 'Hizbullahçı', 'Hizbullahnya', 'Hezbollahs'],
    23: ['Talibanın', 'Talibanlar', 'Talibannya', 'Talebans', 'Talibans'], 66: ['Pasdarans'],
  }, 'ending');
  // Other words that begin with the letters of a name.
  for (const free of ['Hamasa', 'the Sahabi as-Sahabi', 'as-Sahaba', 'Sepahi', 'Sepahan', 'Mukarram Talebani', 'the houses', 'the Islamic States of the age']) assert.deepEqual(entries(free), [], free);
});

test('letters of Cyrillic and Greek that look like Latin ones', () => {
  caught({
    1: ['ІЅІЅ', 'ISІS', 'Ιslamic State', 'dаesh'], 3: ['al-Qаeda', 'Αl-Qaida'], 4: ['АQАР'], 12: ['Bоkо Hаrаm', 'Βοko Haram'], 14: ['al-Shаbaab'], 16: ['НТЅ'], 18: ['Hаmаs', 'Нamas', 'hamаs-flag'], 20: ['Неzbоllаh', 'Hezbοllah'], 23: ['Тaliban', 'Τaliban', 'tаlibаn'], 24: ['Lаshkar-e-Taiba'], 28: ['Hаrkat-ul-Mujahideen'], 34: ['Аnsar al-Sharia'], 65: ['Hоuthi'], 66: ['ІRGС'], 67: ['Нizb ut-Tahrir'], 71: ['Аmaq'],
  }, 'look-alike');
  // Real words of Russian and Greek.
  for (const free of ['хаос и мир', 'Κόσμος', 'Москва', 'Ислам']) assert.deepEqual(entries(free), [], free);
});

test('a name that a tag, an entity or a line end cuts', () => {
  const names: Record<number, string> = { 3: 'al-Qaeda', 12: 'Boko Haram', 13: 'Abu Sayyaf', 14: 'al-Shabaab', 15: 'Nusra Front', 18: 'Hamas', 20: 'Hezbollah', 23: 'Taliban', 24: 'Lashkar-e-Taiba', 27: 'Haqqani Network', 54: 'Macina Liberation Front', 65: 'Houthis', 67: 'Hizb ut-Tahrir', 78: 'al-Furqan Media' };
  for (const [entry, name] of Object.entries(names)) {
    // Inside a word: after its second letter from the end.
    const cut = name.length - 2;
    for (const by of ['&shy;', '&#173;', '&#xAD;', '&amp;shy;', '<wbr>', '<br>', '<br />', '&nbsp;', '\u00a0', '<b>', '</span><span class="x">', '<!-- x -->', '&zwnj;', '&ZeroWidthSpace;', '\n', '-\n', '\u00ad\n', '\r\n']) {
      assert.ok(entries(`x ${name.slice(0, cut)}${by}${name.slice(cut)} y`).includes(Number(entry)), `entry ${entry}, inside a word: ${JSON.stringify(by)}`);
    }
    if (name.includes(' ')) for (const by of ['&nbsp;', '&#160;', '<br>', '<br/>\n', '</b> <i>', '&ensp;', '&#x20;', '<wbr> ', '</td><td>', '<b> </b>']) {
      assert.ok(entries(`x ${name.replace(' ', by)} y`).includes(Number(entry)), `entry ${entry}, between words: ${JSON.stringify(by)}`);
    }
  }
  caught({ 1: ['&#1583;&#1575;&#1593;&#1588;', '&#x62f;اعش', '&Icy;SIS ISI&DScy;'], 18: ['H&amp;#97;mas', 'H&aacute;mas', '<a href="/x" title="Hamas">x</a>', '<img alt="Hamas">'], 20: ['Bo&nbsp;x Hezbo&shy;l<wbr>lah'] }, 'entity');
  // A tag between two words of a sentence makes no name, and an empty line never does.
  for (const free of ['Boko\n\nHaram', '<p>a crisis</p>', 'a &lt; b &amp; c', '&notanentity; x', 'AT&T; x']) assert.deepEqual(entries(free), [], free);
});

/** Every non-match: the phrase, and a sentence with the phrase and the organisation. */
const BOTH_WAYS: [phrase: string, other: string, entry: number][] = [
  ['Marj Dabiq', 'Dabiq magazine', 73], ['مرج دابق', 'مجلة دابق', 73], ['Tafsir al-Manar', 'al-Manar TV', 82], ['تفسير المنار', 'قناة المنار', 82],
  ['Ibn Hamas', 'Hamas', 18], ['Hamas ibn Marwan', 'Hamas', 18], ['ابن حماس', 'حركة حماس', 18], ['حماس بن مروان', 'حركة حماس', 18], ['the Hamasa', 'Hamas', 18], ['Hamasah', 'Hamas', 18],
  ['Isis Copia', 'ISIS', 1], ['Isis', 'ISIS', 1], ['Isis', 'Isis fighters', 1], ['the Islamic State of Afghanistan', 'the Islamic State', 1], ['islamic-state-of-afghanistan', 'islamic-state', 1], ['The Origins of the Islamic State', 'the Islamic State', 1], ['the-origins-of-the-islamic-state', 'islamic-state', 1],
  ['Islamic States in Java', 'the Islamic State', 1], ['Public Freedoms in the Islamic State', 'the Islamic State', 1], ['public-freedoms-in-the-islamic-state', 'islamic-state', 1], ['The Islamic State and The Islamic Personality', 'the Islamic State', 1],
  ['taliban ilm', 'the Taliban', 23], ['طالبان علم', 'حركة طالبان', 23], ["Hudayr al-Kata'ib", "Kata'ib Hezbollah", 21], ['حضير الكتائب', 'كتائب حزب الله', 21], ['Ancar Dine', 'Ansar Dine', 69], ['أنصار الإسلام الأرثوذكسي', 'أنصار الإسلام', 68],
  ['TEMPLE OF ISIS', 'ISIS', 1], ['STATUETTE OF THE GODDESS ISIS', 'ISIS', 1], ['ISIS NURSING HORUS', 'ISIS', 1], ['ISIS AND OSIRIS', 'ISIS', 1], ['ISIS-APHRODITE', 'ISIS', 1], ['THE GODDESS ISIS', 'ISIS', 1],
  ['temple-of-isis', 'isis-attack', 1], ['deity/isis', 'isis-attack', 1], ['isis-nursing-horus', 'isis-attack', 1], ['the-cult-of-isis', 'isis-attack', 1], ['isis-temple', 'isis-attack', 1],
  ['the town of Rumiyah', 'Rumiyah magazine', 72], ['the city of al-Rumiyah', 'Rumiyah', 72], ['Rumiyah near Ctesiphon', 'Rumiyah', 72], ["Rumiyat al-Mada'in", 'Rumiyah', 72],
  ['the Sepahsalar Mosque', 'Sepah', 66], ['Masjed-e Sepah Salar', 'Sepah', 66], ['Bank Sepah', 'Sepah', 66], ['Sepah Bank', 'Sepah', 66], ['EMPEROR GIA LONG', 'GIA', 9], ['gia-long', 'gia-algeria', 9],
];
test('every non-match, both ways: the phrase is free, and the organisation in the same sentence is caught', () => {
  for (const [phrase, other, entry] of BOTH_WAYS) {
    assert.deepEqual(entries(phrase), [], phrase);
    assert.deepEqual(entries(`On ${phrase}, a text`), [], phrase);
    assert.ok(entries(`${phrase}, then ${other} x`).includes(entry), `entry ${entry} after its non-match: ${phrase}`);
    assert.ok(entries(`${other}, then ${phrase} x`).includes(entry), `entry ${entry} before its non-match: ${phrase}`);
  }
  // Each line of the list is tried by one phrase at least.
  NON_MATCHES.forEach((nm, i) => assert.ok(BOTH_WAYS.some(([phrase]) => {
    const n = readings(phrase)[0]!;
    return (['text', 'cased', 'exact', 'slug'] as const).some((k) => { const re = nm[k]; return re !== undefined && new RegExp(re.source, 'u').test(n[k]); });
  }), `non-match ${i + 1}`));
});

test('what stays caught, although it can be another thing: the writer uses other words', () => {
  caught({ 1: ['HEAD OF ISIS', 'topic/isis'], 72: ['Rumiyah', 'al-Rumiyah'], 23: ['Talibani'], 66: ['Sepah'] }, 'stays caught');
});

test('a failure gives the file, the line and the number, and never the label or the text', () => {
  const texts = Object.entries(FORMS).flatMap(([label, forms]) => Object.values(forms).map((text) => ({ label, text })));
  for (const { label, text } of texts) {
    const problems = safetyProblems(['content/en/a.md'], () => `One.\n\n${text}`);
    const own = problems.find((p) => p.message === `content-safety: blocked entry ${number(label)}`);
    assert.ok(own, `entry ${number(label)}`);
    assert.equal(own.line, 3);
    for (const p of problems) assert.match(JSON.stringify(p), /^\{"file":"content\/en\/a\.md","line":\d+,"message":"content-safety: blocked entry \d+"\}$/);
  }
  // Not in the name of a file either.
  const [p, ...rest] = safetyProblems(['a.md', 'content/en/boko-haram.md'], () => '');
  assert.deepEqual([p, rest], [{ file: 'content/ (file 2 of the sorted list of git ls-files)', message: `content-safety: blocked entry ${number('Boko Haram')}, in the name of the file` }, []]);
  // A hit holds numbers and nothing else, so no tool can print what it does not have.
  for (const h of findBlocked('Boko Haram')) assert.deepEqual(Object.entries(h).map(([k, v]) => [k, typeof v]), [['entry', 'number'], ['at', 'number']]);
  // No other file of the tools reads the labels.
  const root = new URL('../', import.meta.url).pathname;
  const files = execFileSync('git', ['grep', '-l', 'safety/blocked', '--', 'tools', 'site'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  assert.ok(files.length >= 4);
  for (const f of files) assert.doesNotMatch(readFileSync(`${root}${f}`, 'utf8'), /\bBLOCKED\b/, f);
});

// That no file of the repository holds a name is the check `safety` (npm run check:data), which reads every file.

test('words of Egyptian history are not caught', () => {
  for (const text of [
    'Isis, the wife of Osiris and mother of Horus, was worshipped at Philae.',
    'The Temple of Isis stands on the island of Agilkia.',
    'The battle of Marj Dabiq in 1516 ended Mamluk rule in Syria.',
    'The Fatimid state moved its capital to Cairo in 973.',
    'Rashid Rida published the journal al-Manar in Cairo.',
    'An armed group attacked visitors at Luxor in 1997.',
    'Saladin prayed in al-Aqsa Mosque; the Church of the Martyrs',
  ]) assert.deepEqual(findBlocked(text), [], text);
});

test('a reviewed string passes whole, and lets nothing else through', () => {
  for (const r of REVIEWED) {
    assert.ok(r.why.length > 10, r.text);
    assert.deepEqual(entries(r.file ? withoutReviewed(r.file, r.text) : r.text), [], r.text);
    if (r.file) assert.notDeepEqual(entries(r.text), [], `${r.text}: needed, and in its file only`);
  }
  const id = 'monument/tomb-of-mesu-isis';
  assert.deepEqual(entries(`"${id}"`), []);
  assert.notDeepEqual(entries(`${id}-fighters`), []);
  assert.notDeepEqual(entries(`x${id}`), []);
  assert.notDeepEqual(entries(`${id} and Boko Haram`), []);
});
