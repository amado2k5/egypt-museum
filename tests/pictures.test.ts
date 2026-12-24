// The picture linker: the two rules, the order, the limit and what is never linked; the link files and their check.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { addedProblems, commonsName, firstRankProblems, linkLine, leadProblems, linkPictures, linkProblems, MAX_PICTURES, printDistance, printOf, readAdded, readLeads, readLinks, readRefused, readWaiting, readWithout, refusedProblems, staleEntries, waitingProblems, withoutProblems, type Added, type Lead, type LinkLine, type Picture, type Plate, type Refused, type Target } from '../tools/ingest/lib/pictures.ts';
import { applyPictureLinks } from '../site/lib/store.ts';

const pic = (n: number, x: Partial<Picture> = {}): Picture => ({ id: `media/commons-${n}`, titles: [`File:Picture ${n}.jpg`], categories: [], flags: [], pixels: 1000, ...x });
const target = (id: string, x: Partial<Target> = {}): Target => ({ id, cls: id.slice(0, id.indexOf('/')), label: id, flags: [], p18: [], ...x });

test('commonsName gives a file name and a category one form', () => {
  assert.equal(commonsName('File:Karnak_temple.jpg'), 'Karnak temple.jpg');
  assert.equal(commonsName('karnak  temple.jpg'), 'Karnak temple.jpg');
  assert.equal(commonsName('Category:Mosque of Ibn Tulun'), 'Mosque of Ibn Tulun');
  // Only the first letter is without regard to case.
  assert.notEqual(commonsName('Karnak Temple.jpg'), commonsName('Karnak temple.jpg'));
  // A composed and a decomposed letter are the same name.
  assert.equal(commonsName('Île de Philæ.jpg'.normalize('NFD')), 'Île de Philæ.jpg');
});

test('a picture is linked by the image statement and by the Commons category', () => {
  const { links, stats } = linkPictures(
    [pic(1, { titles: ['File:Karnak_01.jpg'] }), pic(2, { categories: ['Karnak'] }), pic(3, { categories: ['Luxor Temple'] })],
    [target('monument/karnak', { p18: ['Karnak 01.jpg'], commonscat: 'Karnak' }), target('monument/luxor-temple', { commonscat: 'Luxor_Temple' }), target('place/nowhere', { commonscat: 'Nowhere' })],
  );
  assert.deepEqual(links, [
    { id: 'monument/karnak', img: ['media/commons-1', 'media/commons-2'], by: ['p18', 'category'] },
    { id: 'monument/luxor-temple', img: ['media/commons-3'], by: ['category'] },
  ]);
  assert.equal(stats['record with pictures'], 2);
  assert.equal(stats['link by p18'], 1);
  assert.equal(stats['link by category'], 2);
  assert.equal(stats['lead picture from the image statement'], 1);
});

test('the picture of the image statement leads; the others follow, the largest first; the id decides a tie', () => {
  const pictures = [
    pic(5, { categories: ['Philae'], pixels: 200 }), pic(4, { categories: ['Philae'], pixels: 900 }),
    pic(3, { categories: ['Philae'], pixels: 900 }), pic(9, { titles: ['File:Philae lead.jpg'], categories: ['Philae'], pixels: 1 }),
  ];
  const t = [target('monument/philae', { p18: ['Philae lead.jpg'], commonscat: 'Philae' })];
  const want = ['media/commons-9', 'media/commons-3', 'media/commons-4', 'media/commons-5'];
  assert.deepEqual(linkPictures(pictures, t).links[0].img, want);
  // The order of the input changes nothing.
  assert.deepEqual(linkPictures([...pictures].reverse(), t).links[0].img, want);
  // The picture of the statement is not named twice when it also stands in the category.
  assert.deepEqual(linkPictures(pictures, t).links[0].by, ['p18', 'category', 'category', 'category']);
});

test('a map or a plan comes after the views, and the rest of a long series after the pictures of others', () => {
  const at = 'Kom Ombo';
  const pictures = [
    pic(1, { titles: ['File:Kom Ombo (NYPL 1534467).tif'], categories: [at, '1800s maps of Egypt'], pixels: 9000 }),
    ...[2, 3, 4, 5, 6].map((n) => pic(n, { titles: [`File:Feast at the temple ${n} (big).jpg`], categories: [at], pixels: 8000 - n })),
    pic(7, { titles: ['File:The temple, by Frith.jpg'], categories: [at], pixels: 10 }),
  ];
  const t = [target('place/kom-ombo', { commonscat: at })];
  const want = [2, 3, 4, 7, 5, 6, 1].map((n) => `media/commons-${n}`);
  assert.deepEqual(linkPictures(pictures, t).links[0].img, want);
  assert.deepEqual(linkPictures([...pictures].reverse(), t).links[0].img, want);
  // Where there is only a map, the map leads.
  assert.deepEqual(linkPictures([pictures[0]], t).links[0].img, ['media/commons-1']);
  // A map that is the image statement stands behind the views too; a title that says it is a map is enough.
  assert.equal(linkPictures(pictures, [target('place/kom-ombo', { commonscat: at, p18: ['Kom Ombo (NYPL 1534467).tif'] })]).links[0].img.at(-1), 'media/commons-1');
  const titled = [pic(1, { titles: ['File:Kom Ombo map.jpg'], pixels: 9000 }), pic(2, { categories: [at], pixels: 10 })];
  assert.deepEqual(linkPictures(titled, [target('place/kom-ombo', { commonscat: at, p18: ['Kom Ombo map.jpg'] })]).links[0], { id: 'place/kom-ombo', img: ['media/commons-2', 'media/commons-1'], by: ['category', 'p18'] });
});

test('a category that names a class of things links nothing', () => {
  const pictures = [pic(1, { categories: ['Mosques in Egypt', 'Al-Hakim Mosque'] })];
  const { links, stats } = linkPictures(pictures, [
    target('monument/sidi-arif-mosque', { commonscat: 'Mosques in Egypt' }), target('monument/al-hakim-mosque', { commonscat: 'Al-Hakim Mosque' })]);
  assert.deepEqual(links.map((l) => l.id), ['monument/al-hakim-mosque']);
  assert.equal(stats['record whose Commons category names a class of things: no link by category'], 1);
  // A name with a place in it that is one thing stays.
  assert.equal(linkPictures([pic(2, { categories: ['Statue of Saad Zaghloul in Alexandria'] })], [target('monument/statue-of-saad-zaghloul', { commonscat: 'Statue of Saad Zaghloul in Alexandria' })]).links.length, 1);
});

test('a record gets at most twelve pictures', () => {
  const pictures = Array.from({ length: 30 }, (_, i) => pic(i + 1, { categories: ['Cairo Citadel'], pixels: 100 + i }));
  const { links, stats } = linkPictures(pictures, [target('monument/cairo-citadel', { commonscat: 'Cairo Citadel' })]);
  assert.equal(links[0].img.length, MAX_PICTURES);
  assert.equal(links[0].img[0], 'media/commons-30');
  assert.equal(stats['pictures beyond the twelve of a record, not linked'], 18);
});

test('a person gets a picture by the image statement only, never by the category', () => {
  const pictures = [pic(1, { titles: ['File:Portrait of a painter.jpg'] }), pic(2, { categories: ['A painter'] })];
  const { links } = linkPictures(pictures, [target('person/a-painter', { p18: ['Portrait of a painter.jpg'], commonscat: 'A painter' })]);
  assert.deepEqual(links, [{ id: 'person/a-painter', img: ['media/commons-1'], by: ['p18'] }]);
  assert.deepEqual(linkPictures([pictures[1]], [target('person/a-painter', { commonscat: 'A painter' })]).links, []);
});

test('a museum gets the picture that Wikidata names, and neither a picture of its category nor a plate', () => {
  const pictures = [pic(1, { titles: ['File:The front.jpg'], categories: ['A museum'] }), pic(2, { categories: ['A museum'] })];
  const plate: Plate = { id: 'media/description-1', categories: ['A museum'], shows: ['holder/another-museum'], title: 'View of a museum', flags: [], pixels: 1 };
  const { links } = linkPictures(pictures, [
    target('holder/a-museum', { p18: ['The front.jpg'], commonscat: 'A museum' }), target('holder/another-museum', { commonscat: 'A museum' }),
  ], [], [], [plate]);
  assert.deepEqual(links, [{ id: 'holder/a-museum', img: ['media/commons-1'], by: ['p18'] }]);
});

test('a person who is never shown gets no picture, and the pictures of that person go to no record', () => {
  const pictures = [
    pic(1, { titles: ['File:A miniature.jpg'] }),               // the image statement of the person
    pic(2, { categories: ['A Companion', 'Old Cairo'] }),       // in the category of the person
    pic(3, { categories: ['Old Cairo'] }),
  ];
  const targets = [
    target('person/a-companion', { flags: ['no-depiction'], p18: ['A miniature.jpg'], commonscat: 'A Companion' }),
    // The same file is the image statement of a work, and the category picture also stands in a place's category.
    target('work/a-manuscript', { p18: ['A miniature.jpg'] }),
    target('place/old-cairo', { commonscat: 'Old Cairo' }),
  ];
  const { links, stats, left } = linkPictures(pictures, targets);
  assert.deepEqual(links, [{ id: 'place/old-cairo', img: ['media/commons-3'], by: ['category'] }]);
  assert.equal(stats['picture of the image statement or the category of a person who is never shown: linked to no record'], 2);
  assert.deepEqual(left.map((x) => x.id), ['media/commons-1', 'media/commons-2']);
});

test('a picture that is known under two file names is kept away by either name', () => {
  // The file was renamed on Commons: the statement of the person still holds the old name.
  const { links, stats } = linkPictures(
    [pic(1, { titles: ['File:New name.jpg', 'File:Old name.jpg'] })],
    [target('person/a-companion', { flags: ['no-depiction'], p18: ['Old name.jpg'] }), target('monument/a-mosque', { p18: ['New name.jpg'] })],
  );
  assert.deepEqual(links, []);
  assert.equal(stats['picture of the image statement or the category of a person who is never shown: linked to no record'], 1);
  // Without the person, the picture is found by its second name too.
  assert.deepEqual(linkPictures([pic(1, { titles: ['File:New name.jpg', 'File:Old name.jpg'] })], [target('monument/a-mosque', { p18: ['Old name.jpg'] })]).links,
    [{ id: 'monument/a-mosque', img: ['media/commons-1'], by: ['p18'] }]);
});

test('a picture flagged prophet-depiction is never linked', () => {
  const { links, stats } = linkPictures(
    [pic(1, { titles: ['File:Icon.jpg'], categories: ['A church'], flags: ['prophet-depiction'] })],
    [target('monument/a-church', { p18: ['Icon.jpg'], commonscat: 'A church' })],
  );
  assert.deepEqual(links, []);
  assert.equal(stats['picture flagged prophet-depiction: never linked'], 1);
});

test('human remains never lead: they come last, and a record with nothing else gets no picture', () => {
  const remains = pic(1, { titles: ['File:Mummy.jpg'], categories: ['A tomb'], flags: ['human-remains'], pixels: 9000 });
  const wall = pic(2, { categories: ['A tomb'], pixels: 10 });
  const tomb = target('monument/a-tomb', { p18: ['Mummy.jpg'], commonscat: 'A tomb' });
  // Even the picture of the image statement gives way.
  assert.deepEqual(linkPictures([remains, wall], [tomb]).links, [{ id: 'monument/a-tomb', img: ['media/commons-2', 'media/commons-1'], by: ['category', 'p18'] }]);
  const alone = linkPictures([remains], [tomb, target('event/a-find', { commonscat: 'A tomb' })]);
  assert.deepEqual(alone.links, []);
  assert.equal(alone.stats['record with pictures of human remains only: no picture'], 2);
});

test('an event or a work whose name is a scene of a prophet gets no picture; a building with such a name does', () => {
  const pictures = [pic(1, { categories: ['The Finding of Moses'] }), pic(2, { categories: ['Mosque of the Prophet Daniel'] })];
  const { links, left } = linkPictures(pictures, [
    target('work/the-finding-of-moses', { label: 'The Finding of Moses', commonscat: 'The Finding of Moses' }),
    target('monument/mosque-of-the-prophet-daniel', { label: 'Mosque of the Prophet Daniel', commonscat: 'Mosque of the Prophet Daniel' }),
  ]);
  assert.deepEqual(links.map((l) => l.id), ['monument/mosque-of-the-prophet-daniel']);
  assert.match(left[0].why, /scene of a prophet/);
});

test('the second copy of a picture is left out: the same scan twice, and a cropped copy', () => {
  const pictures = [
    pic(1, { categories: ['TT57'], size: '2500x2000', print: 'ff00ff00ff00ff00', pixels: 5_000_000 }),
    // A second upload of the scan: one bit of the fingerprint differs.
    pic(2, { categories: ['TT57'], size: '2500x2000', print: 'ff00ff00ff00ff01', pixels: 5_000_000 }),
    // The same fingerprint and another size is another scan.
    pic(3, { categories: ['TT57'], size: '1200x900', print: 'ff00ff00ff00ff00', pixels: 1_080_000 }),
    pic(4, { titles: ['File:Portico LCCN94514511.jpg'], categories: ['TT57'], pixels: 900 }),
    pic(5, { titles: ['File:Portico LCCN94514511 (cropped).jpg'], categories: ['TT57'], pixels: 800 }),
    // Two photographs of one street from one camera: the same size, another picture (16 bits differ).
    pic(6, { categories: ['TT57'], size: '4000x3000', print: '0123456789abcdef', pixels: 100 }), pic(7, { categories: ['TT57'], size: '4000x3000', print: '0123456789ab3210', pixels: 100 }),
    // Without a fingerprint nothing is called a copy.
    pic(8, { categories: ['TT57'], size: '30x30', pixels: 90 }), pic(9, { categories: ['TT57'], size: '30x30', pixels: 90 }),
  ];
  const { links, stats } = linkPictures(pictures, [target('monument/tt57', { commonscat: 'TT57' })]);
  assert.deepEqual(links[0].img, ['media/commons-1', 'media/commons-3', 'media/commons-4', 'media/commons-6', 'media/commons-7', 'media/commons-8', 'media/commons-9']);
  assert.equal(stats['second copy of a picture of the same record, not linked'], 2);
  // A cropped copy alone stays: it is the only picture.
  assert.deepEqual(linkPictures([pictures[4]], [target('monument/tt57', { commonscat: 'TT57' })]).links[0].img, ['media/commons-5']);
});

test('the fingerprint of a picture and the distance of two fingerprints', () => {
  // A grey copy of 9 by 8: each row falls from left to right, so every pixel is brighter than the next.
  const falling = Uint8Array.from({ length: 72 }, (_, i) => 200 - (i % 9) * 10);
  assert.equal(printOf(falling), 'ffffffffffffffff');
  assert.equal(printOf(new Uint8Array(72)), '0000000000000000');
  assert.equal(printDistance('ffffffffffffffff', '0000000000000000'), 64);
  assert.equal(printDistance('ff00ff00ff00ff00', 'ff00ff00ff00ff01'), 1);
  assert.equal(printDistance('0123456789abcdef', '0123456789abcdef'), 0);
});

test('the back of a card is never linked', () => {
  const { links, stats } = linkPictures(
    [pic(1, { categories: ['Temple of Dakka', 'Reverses'] }), pic(2, { categories: ['Temple of Dakka', 'Stereo cards of Egypt'] })],
    [target('monument/temple-of-dakka', { commonscat: 'Temple of Dakka' })],
  );
  assert.deepEqual(links[0].img, ['media/commons-2']);
  assert.equal(stats['picture of the back of a card or a print: never linked'], 1);
});

test('a hieroglyphic sign gets no pictures, and a god, a subject, a group and an object get them only by hand', () => {
  const pictures = [pic(1, { categories: ['Amun'] }), pic(2, { categories: ['Amun'] })];
  const all = ['sign/a1', 'deity/amun', 'topic/x', 'group/x', 'object/x'].map((id) => target(id, { commonscat: 'Amun', p18: ['1.jpg'] }));
  assert.deepEqual(linkPictures(pictures, all).links, [], 'no category and no image statement gives them one');
  const by = linkPictures(pictures, all, [], [], [], [{ id: 'deity/amun', img: 'media/commons-2', why: 'x' }, { id: 'object/x', img: 'media/commons-2', why: 'x' }]);
  assert.deepEqual(by.links, [
    { id: 'deity/amun', img: ['media/commons-2'], by: ['hand'] }, { id: 'object/x', img: ['media/commons-2'], by: ['hand'] },
  ], 'only the given picture, and a thing may share it');
  const two = linkPictures(pictures, all, [], [], [], [{ id: 'deity/amun', img: 'media/commons-2', why: 'x' }, { id: 'topic/x', img: 'media/commons-2', why: 'x' }]);
  assert.deepEqual(two.links.map((l) => l.id), ['deity/amun'], 'two pages that are no things do not share a lead picture');
});

test('the link files are read back as they were written', () => {
  const dir = mkdtempSync(join(tmpdir(), 'egypt-links-'));
  try {
    const a = { id: 'monument/karnak', img: ['media/commons-1', 'media/commons-2'], by: ['p18', 'category'] as ('p18' | 'category')[] };
    const b = { id: 'monument/philae', img: ['media/commons-3'], by: ['category'] as ('p18' | 'category')[] };
    writeFileSync(join(dir, 'monument.jsonl'), [a, b].map(linkLine).join('\n') + '\n');
    assert.deepEqual(readLinks(dir, 'derived/pictures'), [
      { ...a, file: 'derived/pictures/monument.jsonl', line: 1 }, { ...b, file: 'derived/pictures/monument.jsonl', line: 2 },
    ]);
    assert.deepEqual(readLinks(join(dir, 'not-there')), []);
  } finally { rmSync(dir, { recursive: true }); }
});

test('the store gives a record its linked pictures after its own, and ignores a link that leads nowhere', () => {
  const byId = new Map<string, { id: string; cls: string; img?: string[] }>([
    ['monument/karnak', { id: 'monument/karnak', cls: 'monument', img: ['media/own-1'] }],
    ['place/cairo', { id: 'place/cairo', cls: 'place' }],
    ['sign/a1', { id: 'sign/a1', cls: 'sign' }],
    ['media/own-1', { id: 'media/own-1', cls: 'media' }], ['media/commons-1', { id: 'media/commons-1', cls: 'media' }],
    ['media/commons-2', { id: 'media/commons-2', cls: 'media' }],
  ]);
  const n = applyPictureLinks(byId, [
    { id: 'monument/karnak', img: ['media/commons-1', 'media/own-1'], by: ['p18', 'category'] },
    { id: 'place/cairo', img: ['media/commons-2', 'media/gone'], by: ['category', 'category'] },
    { id: 'sign/a1', img: ['media/commons-1'], by: ['category'] },
    { id: 'place/gone', img: ['media/commons-1'], by: ['category'] },
    { id: 'place/cairo', img: ['monument/karnak'], by: ['category'] },
  ]);
  assert.deepEqual(byId.get('monument/karnak')!.img, ['media/own-1', 'media/commons-1']);
  assert.deepEqual(byId.get('place/cairo')!.img, ['media/commons-2']);
  assert.equal(byId.get('sign/a1')!.img, undefined);
  assert.equal(n, 3);
});

test('the check of the link files', () => {
  const flags = new Map<string, string[]>([['monument/karnak', []], ['monument/philae', []], ['person/a-companion', ['no-depiction']], ['deity/amun', []], ['sign/a1', []]]);
  const media = new Map<string, string[]>([['media/commons-1', []], ['media/commons-2', ['human-remains']], ['media/commons-3', ['prophet-depiction']]]);
  const line = (id: string, img: string[], n: number, x: Partial<LinkLine> = {}): LinkLine =>
    ({ id, img, by: img.map(() => 'category' as const), file: `derived/pictures/${id.slice(0, id.indexOf('/'))}.jsonl`, line: n, ...x });
  const problems = (links: LinkLine[]) => linkProblems(links, (id) => flags.get(id), (id) => media.get(id)).map((p) => p.message);
  // Human remains may follow a lead picture.
  media.set('media/commons-4', []);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1', 'media/commons-2'], 1), line('monument/philae', ['media/commons-4', 'media/commons-1'], 2)]), []);
  // One picture leads one page only.
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1'], 1), line('monument/philae', ['media/commons-1'], 2)]),
    ['monument/philae: the lead picture media/commons-1 also leads the page of monument/karnak']);
  // A picture given by hand stands in the list.
  const byHand = [line('monument/karnak', ['media/commons-1'], 1, { by: ['hand'] })];
  assert.deepEqual(problems(byHand), ['monument/karnak: media/commons-1 is given by hand and does not stand under "add" (schema/picture-links.json)']);
  assert.deepEqual(linkProblems(byHand, () => [], () => [], [], [{ id: 'monument/karnak', img: 'media/commons-1', why: 'x' }]), []);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-2'], 1)]), ['monument/karnak: the lead picture media/commons-2 shows human remains']);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1', 'media/commons-3'], 1)]), ['monument/karnak: media/commons-3 is flagged prophet-depiction']);
  assert.deepEqual(problems([line('monument/karnak', ['media/gone'], 1)]), ['monument/karnak: media/gone is not a media record']);
  assert.deepEqual(problems([line('person/a-companion', ['media/commons-1'], 1)]), ['person/a-companion: is a person who is never shown and has a picture link']);
  assert.deepEqual(problems([line('monument/gone', ['media/commons-1'], 1)]), ['monument/gone: is not a record']);
  assert.deepEqual(problems([line('sign/a1', ['media/commons-1'], 1)]), ['sign/a1: the class sign gets no pictures from the linker']);
  assert.deepEqual(problems([line('deity/amun', ['media/commons-1'], 1)]), ['deity/amun: a record of the class deity gets a picture from the linker only by hand']);
  assert.deepEqual(problems([line('monument/philae', ['media/commons-4'], 1), line('monument/karnak', ['media/commons-1'], 2)]), ['monument/karnak: the file is not sorted by id']);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1'], 1), line('monument/karnak', ['media/commons-4'], 2)]),
    ['monument/karnak: has two lines', 'monument/karnak: the file is not sorted by id']);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1', 'media/commons-1'], 1)]), ['monument/karnak: names a picture twice']);
  assert.deepEqual(problems([line('monument/karnak', [], 1)]), ['monument/karnak: has a line and no picture']);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1'], 1, { by: [] })]), ['monument/karnak: the rules in "by" do not fit the pictures']);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1'], 1, { file: 'derived/pictures/place.jsonl' })]), ['monument/karnak: stands in derived/pictures/place.jsonl, not in the file of its class']);
  const many = Array.from({ length: 13 }, (_, i) => `media/commons-${100 + i}`);
  for (const m of many) media.set(m, []);
  assert.deepEqual(problems([line('monument/karnak', many, 1)]), ['monument/karnak: has 13 pictures; the limit is 12']);
});

test('a link that a person refused is not made, and the picture stays for other records', () => {
  const pictures = [pic(1, { categories: ['Luxor Temple'], pixels: 900 }), pic(2, { categories: ['Luxor Temple'], pixels: 100 }), pic(3, { titles: ['File:Lead.jpg'] })];
  const targets = [
    target('monument/abu-haggag-mosque', { commonscat: 'Luxor Temple' }), target('monument/luxor-temple', { commonscat: 'Luxor Temple' }),
    target('person/someone', { p18: ['Lead.jpg'] }),
  ];
  const { links, stats } = linkPictures(pictures, targets, [
    { id: 'monument/abu-haggag-mosque', img: 'media/commons-1', why: 'the temple, not the mosque' },
    { id: 'person/someone', img: 'media/commons-3', why: 'another person of the same name' },
  ]);
  assert.deepEqual(links, [
    { id: 'monument/abu-haggag-mosque', img: ['media/commons-2'], by: ['category'] },
    { id: 'monument/luxor-temple', img: ['media/commons-1', 'media/commons-2'], by: ['category', 'category'] },
  ]);
  assert.equal(stats['link refused after a look'], 2);
});

test('a whole category that a person refused links nothing to that record, and the check says so', () => {
  const at = 'Bayt al-Suhaymi';
  const pictures = [pic(1, { categories: [at] }), pic(2, { titles: ['File:The other house.jpg'] })];
  const targets = [target('monument/al-suhaymi-house', { commonscat: at }), target('monument/other-house', { commonscat: 'Bayt_al-Suhaymi', p18: ['The other house.jpg'] })];
  const refused = [{ id: 'monument/other-house', cat: at, why: 'the category of the house beside it' }];
  const { links, stats } = linkPictures(pictures, targets, refused);
  assert.deepEqual(links.map((l) => [l.id, l.img.join()]), [['monument/al-suhaymi-house', 'media/commons-1'], ['monument/other-house', 'media/commons-2']]);
  assert.equal(stats['record whose Commons category was refused after a look: at most the pictures named there'], 1);
  // A picture of the category that does show the record is named in "but".
  const but = [{ ...refused[0], but: ['media/commons-3'] }];
  const more = linkPictures([...pictures, pic(3, { categories: [at] })], targets, but).links;
  assert.deepEqual(more[1], { id: 'monument/other-house', img: ['media/commons-2', 'media/commons-3'], by: ['p18', 'category'] });
  assert.deepEqual(linkProblems([{ ...more[1], file: 'derived/pictures/monument.jsonl', line: 1 }], () => [], () => [], but), []);
  assert.deepEqual(refusedProblems({ not: [{ id: 'monument/a', img: 'media/commons-1', but: ['media/commons-2'], why: 'x' }] }), ['monument/a: "but" is not a list of media records of a category']);
  const line: LinkLine = { id: 'monument/other-house', img: ['media/commons-1'], by: ['category'], file: 'derived/pictures/monument.jsonl', line: 1 };
  assert.deepEqual(linkProblems([line], () => [], () => [], refused).map((p) => p.message),
    ['monument/other-house: the category "Bayt al-Suhaymi" was refused after a look (schema/picture-links.json)']);
  assert.deepEqual(refusedProblems({ not: [{ id: 'monument/a', cat: 'A', img: 'media/commons-1', why: 'x' }, { id: 'monument/a', cat: ' ', why: 'x' }] }),
    ['monument/a: an entry names a picture or a category, not both', 'monument/a: " " is not a category']);
});

test('the list of refused links: its shape, the file of the repository, and the check of a refused link', () => {
  assert.deepEqual(refusedProblems({ not: [] }), []);
  assert.deepEqual(refusedProblems({}), ['"not" is not a list']);
  assert.deepEqual(refusedProblems({ not: [
    { id: 'sign/a1', img: 'media/commons-1', why: 'x' },
    { id: 'monument/karnak', img: 'commons-1', why: 'x' },
    { id: 'monument/karnak', img: 'media/commons-2', why: ' ' },
    { id: 'monument/karnak', img: 'media/commons-3', why: 'x' }, { id: 'monument/karnak', img: 'media/commons-3', why: 'x' },
  ] }), [
    '"sign/a1" is not a record that gets pictures from the linker',
    'monument/karnak: "commons-1" is not a media record',
    'monument/karnak: the entry for media/commons-2 does not say why',
    'monument/karnak: media/commons-3 is refused twice',
  ]);
  // The list of the repository has the right shape.
  assert.ok(Array.isArray(readRefused()));
  const line: LinkLine = { id: 'monument/karnak', img: ['media/commons-1'], by: ['category'], file: 'derived/pictures/monument.jsonl', line: 1 };
  assert.deepEqual(
    linkProblems([line], () => [], () => [], [{ id: 'monument/karnak', img: 'media/commons-1', why: 'x' }]).map((p) => p.message),
    ['monument/karnak: the link to media/commons-1 was refused after a look (schema/picture-links.json)'],
  );
});

// Two records of the mosque of al-Hakim were joined; the refusals of the one that went were silent, and two refused pictures came back.
test('an entry of the list whose record is gone is a problem', () => {
  const got = staleEntries([{ id: 'monument/a' }, { id: 'monument/gone' }, { id: 'monument/gone' }], (id) => id === 'monument/a');
  assert.deepEqual(got.map((p) => p.message.split(';')[0]), ['monument/gone is no record']);
});

test('a person can choose the picture that leads a page, among the pictures that the rules give', () => {
  const pictures = [pic(1, { titles: ['File:Sign.jpg'], pixels: 9000 }), pic(2, { categories: ['Citadel'], pixels: 8000 }), pic(3, { categories: ['Citadel'], pixels: 10 })];
  const targets = [target('monument/citadel', { p18: ['Sign.jpg'], commonscat: 'Citadel' })];
  const { links, stats } = linkPictures(pictures, targets, [], [{ id: 'monument/citadel', img: 'media/commons-3', why: 'the building' }]);
  assert.deepEqual(links, [{ id: 'monument/citadel', img: ['media/commons-3', 'media/commons-1', 'media/commons-2'], by: ['category', 'p18', 'category'] }]);
  assert.equal(stats['lead picture chosen by a person'], 1);

  // A choice never brings in a picture that the rules did not give, and the run says so.
  const other = linkPictures(pictures, targets, [], [{ id: 'monument/citadel', img: 'media/commons-9', why: 'the building' }]);
  assert.deepEqual(other.links[0].img, ['media/commons-1', 'media/commons-2', 'media/commons-3']);
  assert.deepEqual(other.left.map((l) => l.id), ['monument/citadel']);

  // A picture of human remains does not lead, also when somebody chose it.
  const veiled = linkPictures([pic(1, { categories: ['Citadel'] }), pic(2, { categories: ['Citadel'], flags: ['human-remains'] })], targets, [], [{ id: 'monument/citadel', img: 'media/commons-2', why: 'x' }]);
  assert.deepEqual(veiled.links[0].img, ['media/commons-1', 'media/commons-2']);
});

test('the list of chosen lead pictures is well formed', () => {
  assert.ok(readLeads().length > 0);
  assert.deepEqual(leadProblems({ lead: [{ id: 'sign/a1', img: 'media/commons-1', why: 'x' }, { id: 'place/cairo', img: 'commons-1', why: '' }, { id: 'place/cairo', img: 'media/commons-2', why: 'x' }] }), [
    '"sign/a1" is not a record that gets pictures from the linker', 'place/cairo: "commons-1" is not a media record',
    'place/cairo: the lead picture commons-1 has no reason', 'place/cairo: has two lead pictures']);
  assert.deepEqual(leadProblems({}), ['"lead" is not a list']);
});

test('a record that no other picture fits is led by one plate of the Description de l\'Égypte', () => {
  const plate = (n: number, title: string, x: Partial<Plate> = {}): Plate => ({ id: `media/description-${n}`, title, shows: ['place/esna'], categories: [], flags: [], pixels: 1000, ...x });
  const plates = [
    plate(1, 'Esné. Plan des environs', { pixels: 9000 }), plate(2, 'Esné. 1. Vue de la ville; 2. Plan', { pixels: 8000 }),
    plate(3, 'Esné. Détails du portique', { pixels: 7000 }), plate(4, 'Esné. Vue du portique'),
    plate(5, 'Edfou. Vue du temple', { shows: [], categories: ['Edfu'] }),
  ];
  const lead = (t: Target, own = plates, refused: Refused[] = [], leads: Lead[] = []) => linkPictures([], [t], refused, leads, own).links[0];
  // One picture that is a view, although others are larger; the rule stands beside it.
  assert.deepEqual(lead(target('place/esna')), { id: 'place/esna', img: ['media/description-4'], by: ['plate'] });
  assert.deepEqual(lead(target('place/esna'), plates.slice(0, 3))?.img, ['media/description-2']);
  // Without a plate that depicts the record, the Commons category of the plate counts.
  assert.deepEqual(lead(target('place/edfu', { commonscat: 'Edfu' }))?.img, ['media/description-5']);
  // Never for a person, for a record with a picture of its own, for a flagged plate or after a refusal.
  assert.equal(lead(target('person/esna'), [plate(1, 'Vue', { shows: ['person/esna'] })]), undefined);
  assert.equal(lead(target('place/esna', { own: true })), undefined);
  assert.equal(lead(target('place/esna'), [plate(4, 'Vue', { flags: ['human-remains'] })]), undefined);
  assert.deepEqual(lead(target('place/esna'), plates, [{ id: 'place/esna', img: 'media/description-4', why: 'x' }])?.img, ['media/description-2']);
  assert.deepEqual(lead(target('place/esna'), plates, [], [{ id: 'place/esna', img: 'media/description-3', why: 'x' }])?.img, ['media/description-3']);
  // A picture of Commons comes first, and then no plate is added.
  const both = linkPictures([pic(1, { categories: ['Esna'] })], [target('place/esna', { commonscat: 'Esna' })], [], [], plates);
  assert.deepEqual(both.links[0], { id: 'place/esna', img: ['media/commons-1'], by: ['category'] });
});

test('one picture leads one page only; the others go on to their next picture, or get none', () => {
  const at = 'Valley of the Kings';
  const pictures = [
    pic(1, { categories: [at], pixels: 9000 }), pic(2, { categories: [at, 'KV8'], pixels: 100 }), pic(3, { titles: ['File:KV10 map.png'], categories: [at], pixels: 50 }),
  ];
  const targets = [
    target('monument/kv10', { commonscat: 'KV10', p18: ['Picture 1.jpg', 'KV10 map.png'] }), target('monument/kv12', { p18: ['Picture 1.jpg'] }),
    target('monument/kv8', { commonscat: 'KV8', p18: ['Picture 1.jpg'] }), target('place/valley-of-the-kings', { commonscat: at, imp: 1 }),
  ];
  const leads = [{ id: 'place/valley-of-the-kings', img: 'media/commons-1', why: 'the valley' }];
  const { links, stats, left } = linkPictures(pictures, targets, [], leads);
  assert.deepEqual(links.map((l) => [l.id, l.img[0]]), [
    // Its own map is better than no picture; the view that leads the page of the valley stands behind it.
    ['monument/kv10', 'media/commons-3'], ['monument/kv8', 'media/commons-2'], ['place/valley-of-the-kings', 'media/commons-1']]);
  assert.deepEqual(links[1].img, ['media/commons-2', 'media/commons-1']);
  assert.equal(stats['record whose every picture leads the page of another record: no picture'], 1);
  assert.equal(stats['record whose first picture leads the page of another record: its next picture leads'], 2);
  assert.deepEqual(left, [{ id: 'monument/kv12', why: 'the picture media/commons-1 already leads the page of place/valley-of-the-kings, and there is no other' }]);
  // The order of the input changes nothing.
  assert.deepEqual(linkPictures([...pictures].reverse(), [...targets].reverse(), [], leads).links, links);
  // Without a choice of a person, the record that has no other picture keeps the shared one.
  assert.deepEqual(linkPictures(pictures, targets).links.map((l) => [l.id, l.img[0]]).filter((l) => l[1] === 'media/commons-1'), [['monument/kv12', 'media/commons-1']]);
});

test('the more important page keeps the shared picture, and a page with several moves on for a page with one', () => {
  const pictures = [pic(1, { categories: ['Siwa', 'Shali'], pixels: 900 }), pic(2, { categories: ['Siwa', 'Dunes'], pixels: 800 }), pic(3, { categories: ['Cairo', 'Gate'], pixels: 900 }), pic(4, { categories: ['Cairo'], pixels: 100 })];
  const targets = [
    // Both pictures of the oasis are the only ones of another page. The oasis and the dunes are important, the old town is less so.
    target('place/siwa', { commonscat: 'Siwa', imp: 1 }), target('place/shali', { commonscat: 'Shali', imp: 2 }), target('place/dunes', { commonscat: 'Dunes', imp: 1 }),
    // The city has a second picture, so the gate keeps its only one, though the city is more important.
    target('place/cairo', { commonscat: 'Cairo', imp: 1 }), target('monument/gate', { commonscat: 'Gate', imp: 3 }),
  ];
  const { links, left } = linkPictures(pictures, targets);
  assert.deepEqual(links.map((l) => [l.id, l.img[0]]), [
    ['monument/gate', 'media/commons-3'], ['place/cairo', 'media/commons-4'], ['place/dunes', 'media/commons-2'], ['place/siwa', 'media/commons-1']]);
  assert.deepEqual(left.map((x) => x.id), ['place/shali']);
});

test('a person can give a record a picture that no rule gives, from any source, but none that may not be shown', () => {
  const pictures = [pic(1, { titles: ['File:Statue.jpg'], pixels: 9000 }), pic(2), pic(3, { flags: ['prophet-depiction'] }), pic(4, { titles: ['File:Miniature.jpg'] })];
  const coin: Picture = { id: 'media/met-1', titles: [], categories: [], flags: [], pixels: 10 };
  const targets = [target('person/a-sultan', { p18: ['Statue.jpg'] }), target('monument/a-gate'), target('person/a-companion', { flags: ['no-depiction'], p18: ['Miniature.jpg'] })];
  const why = 'x';
  const add: Added[] = [{ id: 'person/a-sultan', img: 'media/met-1', why }, { id: 'monument/a-gate', img: 'media/commons-2', why }];
  const { links, stats } = linkPictures(pictures, targets, [], [], [], add, [coin]);
  assert.deepEqual(links, [
    { id: 'monument/a-gate', img: ['media/commons-2'], by: ['hand'] },
    { id: 'person/a-sultan', img: ['media/met-1', 'media/commons-1'], by: ['hand', 'p18'] }]);
  assert.equal(stats['lead picture given by a person'], 2);
  // A figure of a prophet, a picture of a person who is never shown, and any picture for such a person: never, and the run says so.
  const bad = linkPictures(pictures, targets, [], [], [], [
    { id: 'monument/a-gate', img: 'media/commons-3', why }, { id: 'monument/a-gate', img: 'media/commons-4', why },
    { id: 'person/a-companion', img: 'media/commons-2', why }, { id: 'person/gone', img: 'media/commons-2', why }]);
  assert.deepEqual(bad.links.map((l) => l.id), ['person/a-sultan']);
  assert.deepEqual([...new Set(bad.left.map((l) => l.id))].sort(), ['media/commons-4', 'monument/a-gate', 'person/a-companion', 'person/gone']);
});

test('the lists of given pictures and of records without a free picture are well formed', () => {
  assert.deepEqual(addedProblems({}), ['"add" is not a list']);
  assert.deepEqual(addedProblems({ add: [{ id: 'sign/a1', img: 'media/a', why: 'x' }, { id: 'person/a', img: 'a', why: ' ' }, { id: 'person/b', img: 'media/b', why: 'x' }, { id: 'person/b', img: 'media/b', why: 'x' }], not: [{ id: 'person/b', img: 'media/b', why: 'x' }] }), [
    '"sign/a1" is not a record that gets pictures from the linker', 'person/a: "a" is not a media record', 'person/a: the picture a has no reason',
    'person/b: media/b is given and refused', 'person/b: media/b is given twice', 'person/b: media/b is given and refused']);
  assert.deepEqual(withoutProblems({}), ['"none" is not a list']);
  assert.deepEqual(withoutProblems({ none: [{ id: 'person/a', why: '' }, { id: 'person/a', why: 'x' }] }), ['person/a: the entry does not say why there is no picture', 'person/a: stands twice under "none"']);
  assert.ok(Array.isArray(readAdded()) && Array.isArray(readWithout()));
});

test('a record of the first rank has a picture, or a reason why it has none', () => {
  const got = firstRankProblems(['person/a', 'person/b', 'person/c', 'person/d', 'person/e'], (id) => id === 'person/a' || id === 'person/e', (id) => id === 'person/b',
    [{ id: 'person/c', why: 'no free picture' }, { id: 'person/e', why: 'no free picture' }]);
  assert.deepEqual(got.map((x) => x.slice(0, 40)), ['person/d is of the first rank and has no', 'person/e has a picture and an entry unde']);
  // A picture that is chosen and not fetched yet counts as a reason too.
  assert.deepEqual(firstRankProblems(['person/d'], () => false, () => false, [], new Set(['person/d'])), []);
});

test('the list of the pictures that wait for the harvest is in order', () => {
  const { chosen, look } = readWaiting();
  const with_ = new Set([...readAdded().map((e) => `${e.id} ${e.img}`)]);
  assert.deepEqual(chosen.filter((e) => with_.has(`${e.id} ${e.img}`)), [], 'a picture that is given waits no more');
  const none = new Set(readWithout().map((e) => e.id));
  assert.deepEqual(chosen.filter((e) => none.has(e.id)), [], 'a record under "none" has no picture that waits');
  assert.ok(look.every((e) => e.titles.length > 0));
  const good = { id: 'person/a', img: 'media/commons-1', title: 'File:A.jpg', why: 'a photograph' };
  const say = (e: object) => waitingProblems({ chosen: [e], look: [] });
  assert.deepEqual(say(good), []);
  assert.equal(say({ ...good, why: ' ' }).length, 1);
  assert.equal(say({ ...good, title: 'A.jpg' }).length, 1);
  assert.equal(say({ ...good, caption: 'A in 1920' }).length, 1, 'a caption without the language of the title');
  assert.equal(say({ ...good, id: 'sign/a1' }).length, 1);
  assert.equal(waitingProblems({ chosen: [good, good], look: [] }).length, 1);
  assert.equal(waitingProblems({ chosen: [], look: [{ id: 'place/a', titles: [] }] }).length, 1);
  assert.equal(waitingProblems({}).length, 1);
});
