import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  chooseCopy, frenchTitle, isCropped, libraryNumber, linksOf, namesIn, placeInBook, plateRecord, tableProblems,
  type Chapter, type NameEntry, type PlateRow,
} from '../tools/ingest/lib/description-plates.ts';
import { readJsonl } from '../tools/ingest/lib/jsonl.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const TABLES = join(ROOT, 'schema', 'early-pictures');
const plates = [...readJsonl<PlateRow>(join(TABLES, 'description-plates.jsonl'))];
const names = JSON.parse(readFileSync(join(TABLES, 'description-names.json'), 'utf8')).names as NameEntry[];
const chapters = JSON.parse(readFileSync(join(TABLES, 'chapters.json'), 'utf8')).chapters as Chapter[];
const targets = (title: string, chapter: string) => linksOf(title, { in: chapter }, chapters.find((c) => c.id === chapter)!, names).rel.map((r) => `${r[0]} ${r[1]}`).sort();

test('the number of the library comes from the title of the file', () => {
  assert.equal(libraryNumber('File:Esné (Isnâ) (Latopolis). Zodiaque (NYPL b14212718-1267909).tiff'), '1267909');
  assert.equal(libraryNumber('File:Description de l\'Egypte - Atlas -Flle 44.jpg'), undefined);
});

test('of several copies the largest whole one is taken; equal sizes go to the lower page number', () => {
  const c = (pageid: string, title: string, ow: number, oh: number) => ({ pageid, title, ow, oh });
  assert.equal(chooseCopy([c('9', 'File:A (NYPL b1-1).jpg', 100, 100), c('8', 'File:A (NYPL b1-1).tiff', 200, 100)])?.pageid, '8');
  assert.equal(chooseCopy([c('9', 'File:A (NYPL b1-1) (cropped).jpg', 900, 900), c('8', 'File:A (NYPL b1-1).tiff', 200, 100)])?.pageid, '8');
  assert.equal(chooseCopy([c('10', 'File:A.jpg', 10, 20), c('9', 'File:A.tiff', 20, 10)])?.pageid, '9');
  assert.equal(chooseCopy([c('9', 'File:A (cropped).jpg', 900, 900)]), undefined);
  assert.equal(isCropped('File:The crop of 1800.jpg'), false);
});

test('the French title: slips of typing are put right, the brackets of the library stay', () => {
  assert.equal(frenchTitle('Rosette [Rosetta] and environs. Vue de la ville.'), 'Rosette [Rosetta] et environs. Vue de la ville.');
  assert.equal(frenchTitle('Le Kaire [Cairo]. Vue d\'une ancienne mosquées située près de Bâb el-Nasr.'), 'Le Kaire [Cairo]. Vue d\'une ancienne mosquée située près de Bâb el-Nasr.');
  assert.equal(frenchTitle('Frontispiece, vol. 1'), '');
  assert.equal(frenchTitle('Title page, vol. 1\nDescription de l\'Égypte, ...'), 'Description de l\'Égypte, ...');
});

test('a name counts as whole words only, and not inside a longer name', () => {
  const t: NameEntry[] = [{ fr: ['Karnak'], to: ['place/a'], why: 'x' }, { fr: ['Grand Temple'], to: ['place/b'], why: 'x' }, { fr: ['Grand Temple du sud'], to: ['place/c'], why: 'x' }];
  assert.deepEqual(namesIn('Karnakois. Vue.', 'karnak', t), []);
  assert.deepEqual(namesIn('KARNAK. Plan du Grand Temple du sud.', 'karnak', t).map((f) => f.name), ['Karnak', 'Grand Temple du sud']);
  assert.deepEqual(namesIn('Grand Temple du sud; Grand Temple.', 'karnak', t).map((f) => f.name), ['Grand Temple du sud', 'Grand Temple']);
});

test('the names of 1809 lead to the right records', () => {
  assert.deepEqual(targets('Thèbes. Medynet-Abou [Medinet Habu]. Vue intérieure du péristyle du palais.', 'medinet-habu'),
    ['depicts monument/medinet-habu', 'depicts monument/mortuary-temple-of-ramesses-iii', 'depicts place/thebes']);
  // "The palace" is another temple in each chapter.
  assert.ok(targets('Thèbes. Louqsor [Luxor]. Élévation de la façade du palais.', 'luxor').includes('depicts monument/luxor-temple'));
  assert.ok(targets('Thèbes. Karnak. Vue du palais.', 'karnak').includes('depicts monument/karnak-temple-complex'));
  assert.deepEqual(targets('Le Kaire [Cairo]. Vue de la Mosquée de Soultân Hasan.', 'cairo'), ['depicts monument/masjid-sultan-hasan', 'depicts place/cairo']);
  // Two colossi of Karnak are not the Colossi of Memnon.
  assert.ok(!targets('Thèbes. Karnak. Vue de deux colosses situés au devant de l\'un des pylônes.', 'karnak').includes('depicts monument/colossi-of-memnon'));
  // The mosque beside the gate, not the gate.
  assert.deepEqual(targets('Le Kaire. Vue d\'une ancienne mosquée située près de Bâb el-Nasr.', 'cairo'), ['depicts monument/mosque-of-al-hakim', 'depicts place/cairo']);
  // Two plates of one chapter have the words "topographic plan of the ruins"; only one is a plan of Karnak.
  assert.ok(targets('Thèbes. Karnak. Plan topographique des ruines.', 'karnak').includes('depicts monument/karnak-temple-complex'));
  assert.ok(!targets('Thèbes. Med-A\'moud [Medamud]. 1. Plan topographique des ruines.', 'karnak').includes('depicts monument/karnak-temple-complex'));
  // The town of Abu Girg is not the town of Girga.
  assert.deepEqual(targets('Aboû Girgéh [Abû Jirja]', 'maps'), ['depicts place/abu-jurj']);
});

test('things that come from a place are related to it; a bird of Thebes is not a view of Thebes', () => {
  assert.deepEqual(targets('Minéralogie. Vallée de Qoseyr. Porphyres.', 'stones'), ['related_to place/el-qoseir']);
  assert.deepEqual(targets('Zoologie. Oiseau. Aigle de Thèbes (Aquila heliaca).', 'mammals-and-birds'), []);
  assert.deepEqual(targets('Costumes et portraits. Mourâd Bey.', 'people'), ['depicts person/murad-bey']);
  assert.deepEqual(targets('Pierre trouvée à Rosette (partie inférieure, en langue grecque).', 'writing'), ['depicts object/rosetta-stone']);
});

test('a name without a record gives no link and is reported', () => {
  const r = linksOf('Île de Philæ. Plan du temple de l\'ouest.', { in: 'philae' }, chapters[0], names);
  assert.deepEqual(r.rel.map((e) => e[1]), ['place/philae-island']);
  assert.deepEqual(r.open, ['temple de l\'ouest']);
});

test('the place in the book holds only what the plate prints', () => {
  assert.equal(placeInBook({ part: 'antiquities', vol: 1, pl: '2' }), 'Antiquities, volume 1, plate 2');
  assert.equal(placeInBook({ part: 'natural-history', group: 'Fishes', pl: '4' }), 'Natural History, Fishes, plate 4');
  assert.equal(placeInBook({ part: 'antiquities', vol: 4 }), 'Antiquities, volume 4');
  assert.equal(placeInBook({ part: 'atlas', pl: '43' }), 'Atlas, sheet 43');
});

test('a plate without the public domain mark gets no record', () => {
  const side = { title: 'File:X (NYPL b1-1267830).jpg', pageid: '5', license: 'CC BY-NC 4.0', description_url: 'https://commons.wikimedia.org/wiki/File:X.jpg', description: 'X' };
  const row: PlateRow = { id: '1267830', in: 'philae', part: 'antiquities', en: 'Philae: plan' };
  const pic = { base: 'description/1267830', w: [400], ow: 500, oh: 500, fmt: 'avif' };
  assert.ok('why' in plateRecord(row, chapters[0], side, pic, names, { rank: 1, flags: [], model: 'm' }));
  const ok = plateRecord(row, chapters[0], { ...side, license: 'Public domain', description: 'Île de Philæ. Plan.' }, pic, names, { rank: 1, flags: [], model: 'm' });
  assert.ok('rec' in ok);
  if ('rec' in ok) {
    assert.equal(ok.rec.id, 'media/description-1267830');
    assert.equal(ok.rec.credit, 'New York Public Library, public domain, via Wikimedia Commons');
    assert.equal(ok.rec.names?.[0].lang, 'fr');
    assert.equal(ok.rec.prov.model, 'm');
    assert.deepEqual(ok.rec.rel?.[0].slice(0, 2), ['plate_of', 'work/description-de-legypte']);
  }
});

test('the three hand-written tables fit together', () => {
  assert.deepEqual(tableProblems(plates, names, chapters), []);
  assert.deepEqual(tableProblems([plates[0], plates[0]], [], chapters.filter((c) => c.id === plates[0].in)).length, 2);
});

test('every record that the table of names points to exists', () => {
  const wanted = new Set(names.flatMap((e) => e.to));
  for (const cls of new Set([...wanted].map((id) => id.split('/')[0]))) {
    for (const r of recordsOf(cls)) wanted.delete(r.id);
  }
  assert.deepEqual([...wanted], []);
});

function* recordsOf(cls: string): Generator<Rec> {
  const dir = join(ROOT, 'data', cls);
  for (const f of readdirSync(dir)) if (f.endsWith('.jsonl')) yield* readJsonl<Rec>(join(dir, f));
}
