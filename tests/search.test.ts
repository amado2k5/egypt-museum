// The keys of the names index and the lookup of the search page (site/scripts/search-keys.js, site/lib/search.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexName, nameGroups, namesOf, provincesOf, shards, COMMON_ABOVE, GROUP_ABOVE, NAME_MAX, SPLIT_ABOVE } from '../site/lib/search.ts';
import { typedForms } from '../tools/check/search.ts';
import { museumNumber } from '../site/templates/parts.ts';
import type { R } from '../site/lib/store.ts';
import { cut, fileOf, idKeys, idUrl, keysOf, lookup, norm, score, scoreLoose, shardOf, inProvince, skeleton, skeletonsOf, untitled, type Index, type IndexFile, askedIn, searchAddress } from '../site/scripts/search-keys.js';

test('the plain form: no accents, no vowel marks, one form of alef, ya and ta marbuta', () => {
  assert.equal(norm('Al-Qāhirah'), 'al qahirah');
  assert.equal(norm('  Kafr   el-Sheikh '), 'kafr el sheikh');
  assert.equal(norm('أَبُو سِمْبِل'), 'ابو سمبل');
  assert.equal(norm('إسنا'), norm('اسنا'));
  assert.equal(norm('القاهرة'), norm('القاهره'));
  assert.equal(norm('مصطفى'), norm('مصطفي'));
  // Signs of transliteration and apostrophes leave no gap in the word.
  assert.equal(norm('ʿIzbat al-Burj'), 'izbat al burj');
  assert.equal(norm("Sa'd Zaghlul"), 'sad zaghlul');
  assert.equal(norm('Saint Catherine’s'), 'saint catherines');
});

test('a name and its way of writing without spaces give one key', () => {
  assert.equal(cut('Kafr El Sheikh').sq, 'kafrelsheikh');
  assert.equal(cut('Kafr el-Sheikh').sq, cut('Kafrelsheikh').sq);
  assert.equal(cut('كفر الشيخ').sq, cut('كفرالشيخ').sq);
  assert.equal(cut('كفر أبو سعد').sq, cut('كفرأبوسعد').sq);
  // The article at the start is not part of the key, in either script.
  assert.equal(cut('Al-Qāhirah').sq, 'qahirah');
  assert.equal(cut('القاهرة').sq, cut('قاهرة').sq);
  assert.deepEqual(cut('Ahmad ibn Tulun').kept, ['ahmad', 'tulun']);
  // A name of stop words only keeps them.
  assert.deepEqual(cut('The').kept, ['the']);
  assert.deepEqual(keysOf('Kafr El Sheikh').sort(), ['kafr', 'kafrelsheikh', 'sheikh']);
  // A key of one letter is not kept.
  assert.deepEqual(keysOf('Tomb A 5').sort(), ['tomb', 'tomba5']);
});

test('how well a name answers a query', () => {
  const s = (name: string, q: string) => score(cut(name), cut(q));
  assert.equal(s('Zagazig', 'zagazig'), 100);
  assert.equal(s('Kafr El Sheikh', 'kafrelsheikh'), 100);
  assert.equal(s('Kafr El Sheikh', 'kafr sheikh'), 100);
  assert.equal(s('كفر أبو سعد', 'كفرابوسعد'), 100);
  assert.equal(s('كفرأبوسعد', 'كفر ابو سعد'), 100);
  // Whole words of a longer name come before a name that only begins the same way.
  assert.equal(s('Ahmad ibn Tulun', 'ibn tulun'), 90);
  assert.equal(s('Mosque of Ibn Tulun', 'ibn tulun'), 90);
  assert.equal(s('The Tulunids', 'ibn tulun'), 80);
  assert.equal(s('Tutankhamun', 'tut'), 80);
  assert.equal(s('Sheikh Kafr', 'kafr sheikh'), 70);
  assert.equal(s('Head of Tutankhamun', 'tut'), 60);
  assert.equal(s('Tutankhamun Head', 'head tut'), 50);
  assert.equal(s('Kafr Saqr', 'kafr sheikh'), 0);
  assert.equal(s('Giza', 'gizah'), 0);
});

test('the skeleton is the same for the ways of writing one Arabic name in Latin letters', () => {
  for (const [a, b] of [['mansoura', 'mansurah'], ['sohag', 'suhaj'], ['tanta', 'tantah'], ['asyut', 'assiut'], ['aswan', 'assuan'],
    ['faiyum', 'fayoum'], ['damietta', 'dumyat'], ['zagazig', 'zaqaziq'], ['sharqia', 'sharkia'], ['dakahlia', 'daqahliyah']]) {
    assert.equal(skeleton(a), skeleton(b), `${a} and ${b}`);
  }
  assert.notEqual(skeleton('mansoura'), skeleton('minya'));
  // A word in another script has none.
  assert.equal(skeleton('طنطا'), '');
  assert.deepEqual(skeletonsOf('Al Mansurah'), ['mnsr']);
  assert.equal(scoreLoose(cut('Mansoura'), cut('mansurah')), 30);
  assert.equal(scoreLoose(cut('Minya'), cut('mansurah')), 0);
  // A skeleton of two letters says too little.
  assert.equal(scoreLoose(cut('Qena'), cut('kina')), 0);
});

test('the file of a key follows the split prefixes; a file name is plain ASCII', () => {
  const split = new Set(['ka', 'kaf', 'kafr']);
  assert.equal(shardOf('zagazig', split), 'za');
  assert.equal(shardOf('kom', split), 'ko');
  assert.equal(shardOf('karnak', split), 'kar');
  assert.equal(shardOf('kafr', split), 'kafr');
  assert.equal(shardOf('kafrelsheikh', split), 'kafre');
  assert.equal(shardOf('ka', split), 'ka');
  assert.equal(fileOf('kaf'), 'kaf');
  assert.equal(fileOf('كف'), 'u643u641');
  assert.match(fileOf('ḫw'), /^[a-z0-9]+$/);
});

const rec = (id: string, label: string, names: string[] = [], imp = 3, x: Record<string, unknown> = {}, kind = 'village'): R =>
  ({ id, cls: id.split('/')[0], kind, label, names: names.map((t) => ({ t, lang: 'ar', s: 0 })), url: `/${id}/`, imp, x }) as unknown as R;

test('the names of a record: the label, each name once, and the spelling of the list', () => {
  const r = rec('place/kafr-abu-saad', 'Kafr Abu Saad', ['كفر أبو سعد', 'Kafr Abū Sa‘d', 'Kafr Abu Sa\'d'], 3, { arList: 'كفرأبوسعد' });
  // "Kafr Abu Sa'd" adds no key to "Kafr Abū Sa‘d", and the list's spelling adds none to the Arabic name.
  assert.deepEqual(namesOf(r), ['Kafr Abu Saad', 'كفر أبو سعد', 'Kafr Abū Sa‘d']);
  // The spelling without spaces first: the spaced one still adds its words.
  assert.deepEqual(namesOf(rec('place/b', 'Kafrelsheikh', ['Kafr El Sheikh'])), ['Kafrelsheikh', 'Kafr El Sheikh']);
  assert.deepEqual(namesOf(rec('place/a', 'Tanta', ['طنطا', 'Tantah'])), ['Tanta', 'طنطا', 'Tantah']);
});

/** A small index in memory, made with the code of the build, and the lookup of the page on it. */
function build(records: R[]) {
  const entries = records.flatMap((r) => namesOf(r).flatMap((name) => keysOf(name).map((key) => ({ key, rec: r, name }))));
  const loose = records.flatMap((r) => namesOf(r).flatMap((name) => skeletonsOf(name).map((key) => ({ key, rec: r, name }))));
  const a = shards(entries, 2, 60);
  const b = shards(loose, 3, 0);
  const files = new Map<string, IndexFile>();
  const put = (folder: string, set: typeof a) => {
    for (const [prefix, f] of set.files) {
      const recs: R[] = [];
      const n: (number | [number, string])[] = [];
      for (const e of f.entries) {
        if (!recs.includes(e.rec)) recs.push(e.rec);
        n.push(e.name === e.rec.label ? recs.indexOf(e.rec) : [recs.indexOf(e.rec), e.name]);
      }
      files.set(`/search/${folder}/${fileOf(prefix)}.json`, { v: 1, ...(f.more ? { more: true } : {}), r: recs.map((r) => [r.url, r.label, String(r.x?.hint ?? ''), r.imp ?? 3]), n });
    }
  };
  put('idx', a);
  put('sk', b);
  const index: Index = { v: 1, records: records.length, names: 0, split: a.split, common: a.common, sk: b.split, skCommon: b.common, provinces: provincesOf(records) };
  return { index, a, find: (q: string) => lookup(q, index, (url) => files.get(url) ?? null) };
}

test('a place is found by its English name, its Arabic name, with or without spaces, and by a similar spelling', async () => {
  const { find } = build([
    rec('place/mansoura', 'Mansoura', ['المنصورة', 'Al Mansurah'], 1),
    rec('place/kafr-abu-saad', 'Kafr Abu Saad', ['كفر أبو سعد'], 3, { arList: 'كفرأبوسعد' }),
    rec('place/kafr-saqr', 'Kafr Saqr', ['كفر صقر'], 2),
    rec('person/ahmad-ibn-tulun', 'Ahmad ibn Tulun', ['أحمد بن طولون'], 2),
    rec('state/tulunids', 'The Tulunids', [], 1),
  ]);
  const urls = async (q: string) => (await find(q)).hits.map((h) => h.url);
  assert.deepEqual(await urls('mansoura'), ['/place/mansoura/']);
  assert.deepEqual(await urls('المنصورة'), ['/place/mansoura/']);
  assert.deepEqual(await urls('منصوره'), ['/place/mansoura/']);
  assert.deepEqual(await urls('كفرابوسعد'), ['/place/kafr-abu-saad/']);
  assert.deepEqual(await urls('كفر ابو سعد'), ['/place/kafr-abu-saad/']);
  assert.deepEqual(await urls('kafr'), ['/place/kafr-saqr/', '/place/kafr-abu-saad/']);
  assert.deepEqual(await urls('saad kafr'), ['/place/kafr-abu-saad/']);
  // Whole words first, though the state is better known.
  assert.deepEqual(await urls('ibn tulun'), ['/person/ahmad-ibn-tulun/', '/state/tulunids/']);
  assert.deepEqual(await urls('ابن طولون'), ['/person/ahmad-ibn-tulun/']);
  // No name is written this way; the skeleton finds the city.
  const other = await find('mansoorah');
  assert.deepEqual(other.hits, []);
  assert.deepEqual(other.loose.map((h) => h.url), ['/place/mansoura/']);
  assert.equal((await find('m')).short, true);
});

test('a person of the first rank comes before the hamlets that bear the name; a place of the first rank with this name stays first', async () => {
  const { find } = build([
    rec('place/nasser', 'Nasser', ['ناصر'], 2), rec('place/nasser-2', 'Nasser', ['ناصر'], 3),
    rec('person/gamal-abdel-nasser', 'Gamal Abdel Nasser', ['جمال عبد الناصر'], 1),
    rec('person/amr-nasser', 'Amr Nasser', ['عمرو ناصر'], 3),
    rec('place/aswan', 'Aswan', ['أسوان'], 1), rec('monument/aswan-dam', 'Aswan High Dam', ['السد العالي'], 1),
  ]);
  const urls = async (q: string) => (await find(q)).hits.map((h) => h.url);
  assert.deepEqual(await urls('nasser'), ['/person/gamal-abdel-nasser/', '/place/nasser/', '/place/nasser-2/', '/person/amr-nasser/']);
  assert.equal((await urls('ناصر'))[0], '/person/gamal-abdel-nasser/');
  assert.equal((await urls('aswan'))[0], '/place/aswan/');
});

test('a large file is split by one more letter, and a very common word keeps its best-known names', async () => {
  const many: R[] = [];
  for (let i = 0; i < SPLIT_ABOVE + 200; i++) many.push(rec(`place/izbat-${i}`, `Izbat ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + ((i >> 3) % 26))}n${i}`, [], 3));
  many.push(rec('place/izbat-al-burj', 'Izbat al-Burj', [], 1));
  many.push(rec('place/izbat', 'Izbat', [], 3));
  const { index, a, find } = build(many);
  assert.ok(index.split.includes('iz'), 'the file of "iz" is split');
  assert.ok(index.common.includes('izbat'), '"izbat" is a common word');
  for (const f of a.files.values()) assert.ok(f.entries.length <= SPLIT_ABOVE + 60, 'no file is far above the limit');
  // The common word alone: the best-known names, the place that has this name and nothing more among them.
  const all = await find('izbat');
  assert.equal(all.more, true);
  assert.ok(all.hits.length <= COMMON_ABOVE + 60);
  assert.equal(all.hits[0].url, '/place/izbat/');
  assert.equal(all.hits[1].url, '/place/izbat-al-burj/');
  // With one more word, every place is found by the whole name.
  assert.deepEqual((await find('izbat al burj')).hits.map((h) => h.url), ['/place/izbat-al-burj/']);
  const one = many[1234];
  assert.deepEqual((await find(one.label)).hits.map((h) => h.url), [one.url]);
});

const object = (n: number, label: string, number?: string, fact = 'accession number'): R => ({
  id: `object/t-${n}`, kind: 'object', label, ...(number ? { facts: [{ k: fact, v: number, s: 0 }] } : {}),
}) as unknown as R;

test('an object is also named by the number that its museum gave to it', () => {
  assert.equal(museumNumber(object(1, 'Jar', '26.7.1394')), '26.7.1394');
  assert.equal(museumNumber(object(2, 'Stela', 'E 5350', 'inventory number')), 'E 5350');
  assert.equal(museumNumber(object(3, 'Jar')), undefined);
  // Only an object has a museum number: the same fact on another record is not a name.
  assert.equal(museumNumber({ id: 'place/x', facts: [{ k: 'accession number', v: '1', s: 0 }] } as unknown as R), undefined);
  assert.deepEqual(namesOf(object(1, 'Jar', '26.7.1394')), ['Jar', '26.7.1394']);
});

test('a name that very many objects share is one group; the museum number is never the name of a group', () => {
  const objects: R[] = [];
  for (let i = 0; i <= GROUP_ABOVE; i++) objects.push(object(i, i % 3 ? 'Amulet' : 'amulet', '1'));
  for (let i = 0; i < GROUP_ABOVE; i++) objects.push(object(1000 + i, 'Scarab', '1'));
  objects.push({ id: 'place/amulet', kind: 'village', label: 'Amulet' } as unknown as R);
  const groups = nameGroups(objects);
  // One more than the limit makes a group; exactly the limit does not. Every object has the number "1": no group.
  assert.deepEqual([...groups.keys()], ['amulet']);
  const g = groups.get('amulet')!;
  assert.equal(g.ids.length, GROUP_ABOVE + 1);
  // The spelling that most of the objects use is the name of the group, and the address is the plain name.
  assert.equal(g.name, 'Amulet');
  assert.equal(g.url, '/collection/named/amulet/');
  assert.ok(!g.ids.includes('place/amulet'));
});

test('the address of a group whose name is not in plain Latin letters is a stable code', () => {
  const objects: R[] = [];
  for (let i = 0; i <= GROUP_ABOVE; i++) objects.push(object(i, 'جعران'));
  const url = [...nameGroups(objects).values()][0].url;
  assert.match(url, /^\/collection\/named\/x-[0-9a-f]{12}\/$/);
  assert.equal([...nameGroups(objects).values()][0].url, url);
});

test('a number of Wikidata, Pleiades, GeoNames or VIAF is read from the forms that a visitor may paste', () => {
  for (const q of ['Q1523', ' q1523 ', 'https://www.wikidata.org/wiki/Q1523', 'http://www.wikidata.org/entity/Q1523']) assert.deepEqual(idKeys(q), ['q1523'], q);
  for (const q of ['pleiades 736963', 'Pleiades: 736963', 'https://pleiades.stoa.org/places/736963', 'https://pleiades.stoa.org/places/736963/']) assert.deepEqual(idKeys(q), ['pleiades/736963'], q);
  assert.deepEqual(idKeys('https://www.geonames.org/358619/kafr-el-sheikh.html'), ['geonames/358619']);
  assert.deepEqual(idKeys('http://viaf.org/viaf/89597697'), ['viaf/89597697']);
  assert.deepEqual(idKeys('358619'), ['pleiades/358619', 'geonames/358619', 'viaf/358619']);
  for (const q of ['Q', 'Queen Tiye', '1250', '1952-1970', 'pleiades', 'room 12345', 'geonames in Egypt 12']) assert.deepEqual(idKeys(q), [], q);
  assert.equal(idUrl('q1523'), '/search/id/23.json');
  assert.equal(idUrl('pleiades/736963'), '/search/id/63.json');
  assert.equal(idUrl('q7'), '/search/id/07.json');
});

test('the number of an object is found in the short ways in which visitors write it', async () => {
  // The numbers are of the Met, of Penn, of the Fitzwilliam and of the National Museum of Natural History.
  const { find } = build([
    object(1, 'Shabti', '09.182.7a–c'), object(2, 'Statue', 'E6043'), object(3, 'Jar', 'E.1.1932'),
    object(4, 'Blade', 'A466351-0', 'USNM number'), object(5, 'Bead', '26.7.1394'),
  ].map((r) => ({ ...r, url: `/${r.id}/` }) as R));
  const first = async (q: string) => (await find(q)).hits[0]?.url;
  for (const q of ['09.182.7a–c', '9.182.7', '09.182.7', '9.182.7a-c', '9 182 7']) assert.equal(await first(q), '/object/t-1/', q);
  for (const q of ['E6043', 'E 6043', 'e.6043', '6043']) assert.equal(await first(q), '/object/t-2/', q);
  for (const q of ['E.1.1932', '1.1932', 'E1 1932']) assert.equal(await first(q), '/object/t-3/', q);
  for (const q of ['A466351-0', 'A466351', '466351']) assert.equal(await first(q), '/object/t-4/', q);
  assert.equal(await first('26.7.1394'), '/object/t-5/');
  assert.equal(await first('6044'), undefined);
  // One digit is too short to look up, so "04" keeps its zero.
  assert.deepEqual(cut('04').kept, ['04']);
  assert.equal(cut('بنت ع').sq, 'بنتع');
  assert.deepEqual(cut('09.182.7').kept, ['9', '182', '7']);
  assert.deepEqual(typedForms('09.182.7a–c'), ['9.182.7']);
  assert.deepEqual(typedForms('E6043'), ['6043']);
  assert.deepEqual(typedForms('A466351-0'), ['A466351', '466351']);
  assert.deepEqual(typedForms('26.7.1394'), []);
  // A number is not another spelling of a number, and an ordinal is one word.
  assert.deepEqual(skeletonsOf('E6043'), []);
  assert.deepEqual(cut('18th Dynasty').kept, ['18th', 'dynasty']);
});

// The check found it on 24 December 2026: "12" did not find X12 of Chicago among hundreds of numbers with a 12.
test('a bare number finds the object that has it after its letters, before the numbers that only hold it', async () => {
  const many = Array.from({ length: COMMON_ABOVE + 100 }, (_, i) => object(i, `Bowl ${String.fromCharCode(97 + (i % 26))}${i}`, `12.${i + 1}.7`));
  const { find } = build([...many, object(9001, 'Bracelet with a very long name of its own', 'X12'),
    object(9002, 'Figure of a man, the upper part', 'E12A'), object(9003, 'Figure of a man, the lower part', 'E12B')].map((r) => ({ ...r, url: `/${r.id}/` }) as R));
  assert.equal((await find('12')).hits[0]?.url, '/object/t-9001/');
  // The parts of an object follow, before the numbers that only hold a 12.
  assert.deepEqual((await find('12')).hits.slice(1, 3).map((h) => h.url).sort(), ['/object/t-9002/', '/object/t-9003/']);
  assert.deepEqual((await find('E12')).hits.slice(0, 2).map((h) => h.url).sort(), ['/object/t-9002/', '/object/t-9003/']);
  assert.deepEqual(cut('E77A').stems, ['e77', '77']);
  assert.deepEqual(cut('09.182.7a–c').stems, ['91827']);
  assert.deepEqual(cut('E6043').stems, []);
  assert.deepEqual(cut('Tomb of Ti').stems, []);
  assert.equal(score(cut('X12'), cut('12')), 95);
  assert.equal(score(cut('12'), cut('12')), 100);
  assert.equal(score(cut('12.4.7'), cut('12')), 90);
});

test('the number of a gift that many objects share is not the number of an object', () => {
  assert.equal(museumNumber(object(1, 'Blade', '042207', 'accession lot')), undefined);
});

test('a title of many words is found by its first words', async () => {
  const title = 'Egypt: a man with a water wheel and two oxen beside the river, with palm trees and the pyramids of Giza behind them in the light of the evening. Coloured lithograph by L. Haghe after D. Roberts, 1846';
  const short = indexName(title);
  assert.ok(short.length <= NAME_MAX && title.startsWith(short), short);
  // The cut is between two words.
  assert.equal(title[short.length], ' ', short);
  assert.equal(indexName('Tomb of Nefertari'), 'Tomb of Nefertari');
  const { find } = build([rec('object/wellcome-x', title), rec('object/b', 'Water wheel')]);
  assert.equal((await find('Egypt: a man with a water wheel')).hits[0].url, '/object/wellcome-x/');
});

test('a title before a name is dropped when no record has the name with it', async () => {
  assert.equal(untitled('الملك فاروق'), 'فاروق');
  assert.equal(untitled('King Farouk'), 'Farouk');
  assert.equal(untitled('the Mosque of Ibn Tulun'), 'Ibn Tulun');
  assert.equal(untitled('جامع الحسين'), 'الحسين');
  // A title alone, and a name that begins with no title, stay as they are.
  assert.equal(untitled('الرئيس'), '');
  assert.equal(untitled('Umm Kulthum'), '');
  assert.equal(untitled('عمرو بن العاص'), '');
  const { find } = build([
    rec('person/farouk-of-egypt', 'Farouk of Egypt', ['فاروق الأول'], 1),
    rec('person/anwar-sadat', 'Anwar Sadat', ['أنور السادات'], 1),
    rec('person/hatshepsut', 'Hatshepsut', ['حتشبسوت'], 1),
    rec('object/head', 'Head of Queen Hatshepsut', [], 3),
    rec('person/baybars', 'Baybars', ['السلطان الظاهر بيبرس'], 1),
    rec('person/al-shafii', "Al-Shafi'i", [], 1),
    rec('place/king-mariout', 'King Mariout', [], 2), rec('person/mariout', 'Mariout', [], 2),
    rec('person/muhammad-ali', 'Muhammad Ali', [], 1), rec('person/muhammad-ali-2', 'Prince Muhammad Ali of Egypt', [], 2),
  ]);
  const ask = async (q: string) => { const r = await find(q); return [r.as, ...r.hits.map((h) => h.url)]; };
  assert.deepEqual(await ask('الملك فاروق'), ['فاروق', '/person/farouk-of-egypt/']);
  assert.deepEqual(await ask('King Farouk'), ['Farouk', '/person/farouk-of-egypt/']);
  assert.deepEqual(await ask('الرئيس السادات'), ['السادات', '/person/anwar-sadat/']);
  // Two titles, one after the other.
  assert.deepEqual(await ask('السيد الرئيس السادات'), ['السادات', '/person/anwar-sadat/']);
  // A name that has the title is found with it, and nothing is said of another query.
  assert.deepEqual(await ask('السلطان الظاهر بيبرس'), [undefined, '/person/baybars/']);
  assert.deepEqual(await ask('King Mariout'), [undefined, '/place/king-mariout/']);
  // The queen herself before the works that name her with her title.
  assert.deepEqual(await ask('Queen Hatshepsut'), [undefined, '/person/hatshepsut/', '/object/head/']);
  assert.deepEqual(await ask('Prince Muhammad Ali'), [undefined, '/person/muhammad-ali-2/']);
  // Nothing under either form: the similar spellings of the whole query, as before.
  const none = await find('King Nobody');
  assert.deepEqual([none.as, none.hits.length], [undefined, 0]);
});

test('a town is found as Egyptians write it in Latin letters, short words included', async () => {
  const { find } = build([rec('place/mit-ghamr', 'Mit Ghamr', ['ميت غمر']), rec('place/shibin-el-kom', 'Shibin El Kom', ['شبين الكوم']), rec('place/sers', 'Sirs al Layyānah'), rec('place/ghamra', 'Ghamra'),
    rec('place/minya-al-qamh', 'Minya al-Qamh'), rec('place/mit-abu-el-kom', 'Mit Abu El Kom')]);
  for (const [q, url] of [['Meet Ghamr', '/place/mit-ghamr/'], ['Shebeen El Kom', '/place/shibin-el-kom/'], ['Sers El Lyan', '/place/sers/'],
    ['Menia El Kamh', '/place/minya-al-qamh/'], ['Meet Abo El Kom', '/place/mit-abu-el-kom/']]) {
    const r = await find(q);
    assert.deepEqual([...r.hits, ...r.loose].map((h) => h.url), [url], q);
  }
  const short = await find('Meet');
  assert.deepEqual([...short.hits, ...short.loose], []);
});

test('a village is found with its governorate behind it, in English and in Arabic', async () => {
  const gov = (slug: string, label: string, names: string[]) => rec(`place/${slug}`, label, names, 1, {}, 'governorate');
  const { find, index } = build([
    gov('monufia-governorate', 'Monufia Governorate', ['محافظة المنوفية', 'Menoufia Governorate', 'Debrky - Monuf']),
    gov('beni-suef-governorate', 'Beni Suef Governorate', ['محافظة بني سويف', 'بني سويف']),
    gov('qena-governorate', 'Qena Governorate', ['محافظة قنا', 'صعيد مصر']),
    gov('aswan-governorate', 'Aswan Governorate', []),
    rec('place/kom-ombo', 'Kom Ombo', [], 3, { hint: 'City · Aswan Governorate' }), rec('object/photo', 'Kom Ombo, near Aswan', [], 3, { hint: 'Photograph' }),
    rec('place/tala', 'Tala', ['تلا'], 3, { hint: 'City · Markaz Tala, Monufia Governorate' }),
    rec('place/tala-2', 'Tala', ['تلا'], 3, { hint: 'Village · Markaz Al-Fashn, Beni Suef Governorate' }),
    rec('place/mit-abu-el-kom', 'Mit Abu El Kom', [], 3, { hint: 'Village · Markaz Tala, Monufia Governorate' }),
  ]);
  assert.deepEqual(index.provinces?.map((p) => p.length), [4, 3, 3, 2]);
  for (const [q, url] of [['Tala, Monufia', '/place/tala/'], ['tala menofeya', '/place/tala/'], ['Tala in Beni Suef Governorate', '/place/tala-2/'], ['تلا المنوفية', '/place/tala/'],
    ['قرية تلا محافظة بني سويف', '/place/tala-2/'], ['Meet Abo El Kom Monufia', '/place/mit-abu-el-kom/']]) {
    const r = await find(q);
    assert.deepEqual([...r.hits, ...r.loose].map((h) => h.url), [url], q);
    assert.match(r.province ?? '', /Governorate$/, q);
  }
  assert.deepEqual((await find('Kom Ombo Aswan')).hits.map((h) => h.url), ['/place/kom-ombo/', '/object/photo/']);
  assert.equal(inProvince('Monufia', index.provinces), null);
  assert.equal((await find('Tala')).province, undefined);
  assert.deepEqual((await find('Tala, Qena')).hits, []);
});

test('the words of a search stand behind the "#", and an older address is still read', () => {
  const at = (path: string) => { const { hash, search } = new URL(path, 'https://egypt.islam.museum'); return askedIn({ hash, search }); };
  for (const q of ['Aswan', 'كفر أبو', '26.7.1394', 'a & b = c #d', '100% + 1']) {
    const address = searchAddress(q);
    assert.equal(at(address), q);
    assert.equal(new URL(address, 'https://egypt.islam.museum').search, '', 'no server gets the words');
  }
  assert.equal(at('/search/?q=kafr+el'), 'kafr el');
  assert.equal(at('/search/#main'), '');
  assert.equal(searchAddress('  '), '/search/');
});
