// The picture linker: the two rules, the order, the limit and what is never linked; the link files and their check.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { commonsName, linkLine, linkPictures, linkProblems, MAX_PICTURES, printDistance, printOf, readLinks, readRefused, refusedProblems, type LinkLine, type Picture, type Target } from '../tools/ingest/lib/pictures.ts';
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

test('classes outside the six get no pictures', () => {
  assert.deepEqual(linkPictures([pic(1, { categories: ['Amun'] })], [target('deity/amun', { commonscat: 'Amun' }), target('topic/x', { commonscat: 'Amun' })]).links, []);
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
    ['deity/amun', { id: 'deity/amun', cls: 'deity' }],
    ['media/own-1', { id: 'media/own-1', cls: 'media' }], ['media/commons-1', { id: 'media/commons-1', cls: 'media' }],
    ['media/commons-2', { id: 'media/commons-2', cls: 'media' }],
  ]);
  const n = applyPictureLinks(byId, [
    { id: 'monument/karnak', img: ['media/commons-1', 'media/own-1'], by: ['p18', 'category'] },
    { id: 'place/cairo', img: ['media/commons-2', 'media/gone'], by: ['category', 'category'] },
    { id: 'deity/amun', img: ['media/commons-1'], by: ['category'] },
    { id: 'place/gone', img: ['media/commons-1'], by: ['category'] },
    { id: 'place/cairo', img: ['monument/karnak'], by: ['category'] },
  ]);
  assert.deepEqual(byId.get('monument/karnak')!.img, ['media/own-1', 'media/commons-1']);
  assert.deepEqual(byId.get('place/cairo')!.img, ['media/commons-2']);
  assert.equal(byId.get('deity/amun')!.img, undefined);
  assert.equal(n, 3);
});

test('the check of the link files', () => {
  const flags = new Map<string, string[]>([['monument/karnak', []], ['monument/philae', []], ['person/a-companion', ['no-depiction']], ['deity/amun', []]]);
  const media = new Map<string, string[]>([['media/commons-1', []], ['media/commons-2', ['human-remains']], ['media/commons-3', ['prophet-depiction']]]);
  const line = (id: string, img: string[], n: number, x: Partial<LinkLine> = {}): LinkLine =>
    ({ id, img, by: img.map(() => 'category' as const), file: `derived/pictures/${id.slice(0, id.indexOf('/'))}.jsonl`, line: n, ...x });
  const problems = (links: LinkLine[]) => linkProblems(links, (id) => flags.get(id), (id) => media.get(id)).map((p) => p.message);
  // Human remains may follow a lead picture.
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1', 'media/commons-2'], 1), line('monument/philae', ['media/commons-1'], 2)]), []);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-2'], 1)]), ['monument/karnak: the lead picture media/commons-2 shows human remains']);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1', 'media/commons-3'], 1)]), ['monument/karnak: media/commons-3 is flagged prophet-depiction']);
  assert.deepEqual(problems([line('monument/karnak', ['media/gone'], 1)]), ['monument/karnak: media/gone is not a media record']);
  assert.deepEqual(problems([line('person/a-companion', ['media/commons-1'], 1)]), ['person/a-companion: is a person who is never shown and has a picture link']);
  assert.deepEqual(problems([line('monument/gone', ['media/commons-1'], 1)]), ['monument/gone: is not a record']);
  assert.deepEqual(problems([line('deity/amun', ['media/commons-1'], 1)]), ['deity/amun: the class deity gets no pictures from the linker']);
  assert.deepEqual(problems([line('monument/philae', ['media/commons-1'], 1), line('monument/karnak', ['media/commons-1'], 2)]), ['monument/karnak: the file is not sorted by id']);
  assert.deepEqual(problems([line('monument/karnak', ['media/commons-1'], 1), line('monument/karnak', ['media/commons-1'], 2)]),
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

test('the list of refused links: its shape, the file of the repository, and the check of a refused link', () => {
  assert.deepEqual(refusedProblems({ not: [] }), []);
  assert.deepEqual(refusedProblems({}), ['"not" is not a list']);
  assert.deepEqual(refusedProblems({ not: [
    { id: 'deity/amun', img: 'media/commons-1', why: 'x' },
    { id: 'monument/karnak', img: 'commons-1', why: 'x' },
    { id: 'monument/karnak', img: 'media/commons-2', why: ' ' },
    { id: 'monument/karnak', img: 'media/commons-3', why: 'x' }, { id: 'monument/karnak', img: 'media/commons-3', why: 'x' },
  ] }), [
    '"deity/amun" is not a record that gets pictures from the linker',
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
