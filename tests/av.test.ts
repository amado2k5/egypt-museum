// Film, sound and shapes: the captions, the records, the arguments of the encoder, and the pages' own words.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { captionLicence, figure } from '../site/templates/parts.ts';
import { isPiece, length, pieceUrl } from '../site/templates/av.ts';
import { fileSize, modelSection } from '../site/templates/model.ts';
import type { R, Store } from '../site/lib/store.ts';
import { playFaults } from '../tools/check/media.ts';
import { pieceRecord, type FileNote, type Told } from '../tools/ingest/film-sound.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';
import { encodeArgs, type Piece } from '../tools/media/av.ts';
import { clock, descriptionsVtt, passages, readVtt, secondsOf, vttFaults } from '../tools/media/lib/vtt.ts';

const VTT = `WEBVTT

NOTE
A note is not a caption.

00:00:01.000 --> 00:00:03.000
<v Reporter>We are standing
in the square.

00:00:03.000 --> 00:00:05.500
You can see it.

00:00:09.000 --> 00:00:10.000
<v Voice in the studio>Take your time.
`;

test('a caption file is read with its times, its lines and its speakers; notes are left out', () => {
  const cues = readVtt(VTT);
  assert.equal(cues.length, 3);
  assert.deepEqual(cues[0], { from: 1, to: 3, text: ['We are standing', 'in the square.'], who: 'Reporter' });
  assert.equal(cues[1].who, undefined);
  assert.deepEqual(vttFaults(cues, 10), []);
});

test('a caption file that a browser would read in another way is refused', () => {
  assert.throws(() => readVtt('1\n00:00:01.000 --> 00:00:02.000\nx\n'), /not WEBVTT/);
  assert.throws(() => readVtt('WEBVTT\n\n00:01 --> 00:02\nx\n'), /not a time/);
  assert.throws(() => readVtt('WEBVTT\n\nx\n'), /does not start a cue/);
  assert.throws(() => readVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<b>x</b>\n'), /a mark/);
});

test('captions that overlap, run past the end or have long lines are named with their time', () => {
  const at = (from: number, to: number, ...text: string[]) => ({ from, to, text });
  assert.deepEqual(vttFaults([], 10), ['there is no caption']);
  assert.match(vttFaults([at(0, 3, 'a'), at(2, 4, 'b')], 10)[0], /^0:02: the caption starts before/);
  assert.match(vttFaults([at(5, 5, 'a')], 10)[0], /ends before it starts/);
  assert.match(vttFaults([at(8, 11, 'a')], 10)[0], /after the piece/);
  assert.match(vttFaults([at(1, 2, 'a', 'b', 'c')], 10)[0], /more than 2 lines/);
  assert.match(vttFaults([at(1, 2, 'x'.repeat(43))], 10)[0], /43 letters/);
});

test('the transcript starts a new passage at another speaker, at a silence, and at the end of a long sentence', () => {
  assert.deepEqual(passages(readVtt(VTT)), [
    { from: 1, who: 'Reporter', text: 'We are standing in the square. You can see it.' },
    { from: 9, who: 'Voice in the studio', text: 'Take your time.' },
  ]);
  const cue = (from: number, text: string) => ({ from, to: from + 1, text: [text] });
  assert.equal(passages([cue(0, 'One.'), cue(1, 'Two.'), cue(2, 'Three.')], 9).length, 2);
  // A sentence is never cut, however long it is.
  assert.equal(passages([cue(0, 'one'), cue(1, 'two'), cue(2, 'three.')], 3).length, 1);
});

test('times are written as a player shows them, and read back', () => {
  assert.equal(clock(75.9), '1:15');
  assert.equal(clock(3725), '1:02:05');
  assert.equal(secondsOf('1:15'), 75);
  assert.equal(secondsOf('1:02:05'), 3725);
  assert.throws(() => secondsOf('1:75'), /not a time/);
});

test('what is seen becomes a file of descriptions: each line stands until the next', () => {
  assert.equal(descriptionsVtt([['0:00', 'A gate.'], ['0:04', 'Two flags.']], 6.5),
    'WEBVTT\n\n00:00:00.000 --> 00:00:04.000\nA gate.\n\n00:00:04.000 --> 00:00:06.500\nTwo flags.\n');
});

test('the encoder gets the part, the size and no sound for a silent film', () => {
  const film: Piece = { slug: 'x', kind: 'film', label: 'A film', from: 'a.mpeg', cut: [104.84, 169.4], filter: 'yadif' };
  const args = encodeArgs(film, 'in', 'out');
  assert.deepEqual(args.slice(args.indexOf('-ss'), args.indexOf('-ss') + 6), ['-ss', '104.84', '-t', '64.56', '-i', 'in']);
  assert.match(args[args.indexOf('-vf') + 1], /^yadif,scale='trunc\(min\(960,/);
  assert.ok(args.includes('libx264') && args.includes('aac') && args.at(-1) === 'out');
  assert.equal(args[args.indexOf('-map_metadata') + 1], '-1', 'nothing of the source file is carried over unseen');
  const silent = encodeArgs({ ...film, silent: true }, 'in', 'out');
  assert.ok(silent.includes('-an') && !silent.includes('aac'));
  const sound = encodeArgs({ slug: 'y', kind: 'sound', label: 'A sound', from: 'a.mp3' }, 'in', 'out');
  assert.ok(sound.includes('-vn') && !sound.includes('libx264') && !sound.includes('-ss'));
});

const told = (more: Partial<Told> = {}): Told => ({
  slug: 'a-film', kind: 'film', label: 'A film', from: 'a.mp4', date: { y: 1956, p: 'year' }, desc: 'A film.', maker: 'Somebody', credit: 'Somebody',
  lic: 'cc-by', licence: 'CC BY 3.0', licence_url: 'https://creativecommons.org/licenses/by/3.0/', page: 'https://example.org/1', ground: 'The maker gave this licence.',
  seen: [['0:00', 'A gate.']], silent: true, rel: [['depicts', 'place/cairo']], src: [{ id: 'source/test' }], ...more,
});
const note = (more: Partial<FileNote> = {}): FileNote => ({ key: 'film/a-film.mp4', n: 1000, dur: 60, w: 640, h: 480, still: { w: [400, 640], ow: 640, oh: 480 }, ...more });
const written = { by: 'A model', on: { y: 2026, m: 12, d: 24, p: 'day' } } as const;

test('the record of a film holds its file, its still, its ground and its words', () => {
  const rec = pieceRecord(told(), note(), written);
  assert.equal(rec.id, 'media/a-film');
  assert.deepEqual(rec.play, { key: 'film/a-film.mp4', n: 1000, w: 640, h: 480, dur: 60 });
  assert.deepEqual(rec.file, { base: 'film/a-film', w: [400, 640], ow: 640, oh: 480, fmt: 'avif' });
  assert.equal(rec.x?.silent, true);
  assert.deepEqual(playFaults(rec), []);
});

test('a film without words, or with sound and no captions, is refused', () => {
  const faults = (p: Partial<Told>, n: Partial<FileNote> = {}) => playFaults(pieceRecord(told(p), note(n), written)).join('; ');
  assert.match(faults({ seen: undefined }), /no description of what is seen/);
  assert.match(faults({ silent: undefined }), /sound without captions/);
  assert.equal(faults({ silent: undefined, captions: ['en'] }), '');
  assert.match(faults({ ground: '' }), /no ground/);
  assert.match(faults({}, { still: undefined }), /no still/);
  assert.match(faults({}, { key: 'film/a-film-960.mp4' }), /ends like the width/);
  assert.match(faults({}, { key: 'film/a-film.webm' }), /not the address of a \.mp4/);
  const sound = { kind: 'sound', seen: undefined, heard: [['0:00', 'A drum.']] } as Partial<Told>;
  assert.equal(faults(sound, { key: 'sound/a-film.m4a', still: undefined, w: undefined, h: undefined }), '');
  assert.match(faults({ ...sound, heard: undefined }, { key: 'sound/a-film.m4a', still: undefined }), /no description of what is heard/);
});

const records = (file: string): Rec[] => readFileSync(join(ROOT, 'data', 'media', file), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Rec);

test('every film and sound of the museum: captions that fit, words in the order of time, and no caption file too many', () => {
  const want = new Set<string>();
  const list = records('film-sound-00.jsonl');
  assert.ok(list.length > 0);
  for (const rec of list) {
    assert.deepEqual(playFaults(rec), [], rec.id);
    const slug = rec.id.slice(6);
    for (const lang of rec.play!.captions ?? []) {
      const f = `${slug}.${lang}.vtt`;
      want.add(f);
      assert.deepEqual(vttFaults(readVtt(readFileSync(join(ROOT, 'content', 'en', 'av', f), 'utf8'), f), rec.play!.dur!), [], f);
    }
    for (const key of ['seen', 'heard']) {
      const at = ((rec.x?.[key] ?? []) as [string, string][]).map(([t]) => secondsOf(t));
      assert.deepEqual(at, at.slice().sort((a, b) => a - b), `${rec.id}, ${key}`);
      assert.ok(at.every((t) => t < rec.play!.dur!), `${rec.id}, ${key}`);
    }
    const speech = rec.x?.speech as { lang: string } | undefined;
    if (speech) assert.ok(rec.play!.captions?.includes(speech.lang) && rec.play!.captions.includes('en'), `${rec.id}: captions in the language of the speech and in English`);
  }
  assert.deepEqual(readdirSync(join(ROOT, 'content', 'en', 'av')).filter((f) => f.endsWith('.vtt')).sort(), [...want].sort());
});

const store = (media: Partial<R>[]): Store => ({
  byId: new Map(media.map((m) => [m.id!, m as R])), schema: { licences: { 'cc-by': { label: 'CC BY' } } },
}) as unknown as Store;

test('a model has a still, a button that waits for the script, and a link to the file for a visitor without it', () => {
  const m = { ...records('petrie-00.jsonl')[0], cls: 'media', slug: 'petrie-uc14996', inb: [] } as unknown as R;
  const html = String((figure(store([m]), m.id, true) as { s: string }).s);
  assert.match(html, /<figure class="fig model lead" data-model="\/media\/petrie\/uc14996\.glb">/);
  assert.match(html, /<button type="button" class="model-start" hidden>/);
  assert.match(html, /<a href="\/media\/petrie\/uc14996\.glb" download>/);
  assert.match(html, /<img src="\/media\/petrie\/uc14996-960\.avif"/);
  // The parts that only the script can use are in a template, so a page without the script does not show them.
  assert.ok(html.indexOf('<canvas') > html.indexOf('<template>') && html.indexOf('</canvas>') < html.indexOf('</template>'));
  assert.ok(!/ style=| onclick=/.test(html));
  assert.equal(captionLicence(m, { 'cc-by': { label: 'CC BY' } })?.label, 'CC BY 4.0');
});

test('the page of a vessel says what the scan does not hold, and how much smaller the copy is', () => {
  const [m] = records('petrie-00.jsonl');
  const r = { id: 'object/x', img: [m.id], x: { record_url: 'https://example.org/v' }, rel: [], inb: [] } as unknown as R;
  const s = String((modelSection(store([m as unknown as R]), r) as { s: string }).s);
  assert.match(s, /the shape and not the colour/);
  assert.match(s, /39,999 triangles instead of 1,337,751/);
  assert.match(s, /href="https:\/\/example\.org\/v"/);
  assert.match(s, /The gaps stay as they are/);
  const mended = { ...m, x: { ...m.x, repaired: true } } as unknown as R;
  const t = String((modelSection(store([mended]), r) as { s: string }).s);
  assert.match(t, /repaired some places/);
  assert.ok(!t.includes('The gaps stay as they are'));
  assert.equal(modelSection(store([]), { ...r, img: [] } as R), '');
});

test('small words: the length, the size, the address', () => {
  assert.equal(length(335), '5 minutes 35 seconds');
  assert.equal(length(61, true), '1 min 1 s');
  assert.equal(length(120, true), '2 min');
  assert.equal(length(10.7), '11 seconds');
  assert.equal(fileSize(490176), '490 kB');
  assert.equal(fileSize(17918988), '17.9 MB');
  const film = { id: 'media/a-film', slug: 'a-film', kind: 'film', play: { key: 'film/a-film.mp4', n: 1 } } as unknown as R;
  assert.equal(pieceUrl(film), '/collection/film-sound-shapes/a-film/');
  assert.ok(isPiece(film) && !isPiece({ ...film, kind: 'model' } as R) && !isPiece(undefined));
});
