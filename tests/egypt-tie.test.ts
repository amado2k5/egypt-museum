// What a record has to do with Egypt: the words of islam.museum's records (tools/ingest/lib/names-egypt.ts), the family
// and the teachers of a person at Wikidata (belong.ts), and the line "In Egypt" (ties.ts, schema/ties.json).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { belongFile, belonging } from '../tools/ingest/lib/belong.ts';
import { allRecords } from '../tools/ingest/lib/jsonl.ts';
import { aboutEgypt, egyptReader } from '../tools/ingest/lib/names-egypt.ts';
import { addTies, TIE, tiesFile, type TiesFile } from '../tools/ingest/lib/ties.ts';
import type { Fact, Src } from '../tools/ingest/lib/types.ts';
import type { WdEntity } from '../tools/ingest/lib/wd.ts';

const names = egyptReader(belongFile());
const says = (en: string, ar = '', more: Record<string, unknown> = {}) => names({ id: 'person/x', summary: { en, ar }, ...more });

test('the name of Egypt must stand alone: a banker, a town in Libya, a death and half a verse are not Egypt', () => {
  for (const ar of ['وُلد في مصر ومات بها', 'قدم إلى مصر فأقام', 'من علماء المصريين', 'بنى مدرسة بالقاهرة', 'سمع بالإسكندرية', 'والي الديار المصرية', 'وبمصر من البوصيري']) assert.ok(says('A scholar', ar), ar);
  for (const ar of ['مصرفي ورجل أعمال إماراتي', 'سياسي من مصراتة', 'كان مصرعه سنة ٤٠٠', 'والقصر على مصراع الباب', 'وكان مصرًّا على رأيه']) assert.equal(says('A scholar', ar), undefined, ar);
  assert.ok(says('He taught hadith in Cairo'));
  assert.equal(says('An Emirati banker, born 1954'), undefined);
});

test('a mamluk is a slave soldier of any land, and only the state of the Mamluks is of Egypt; the name of an age says nothing', () => {
  assert.equal(says('A mamluk of the Seljuk sultan Malik-shah'), undefined);
  assert.ok(says('A judge under the Mamluk sultans'));
  assert.equal(says('A poet', '', { periods: ['period/mamluk-egypt'], provenance: { source: 'Khitat of Egypt' } }), undefined);
  assert.equal(says('A jurist', '', { relations: [{ type: 'lived_in', target: 'place/misr' }] }), 'place/misr');
});

test('a record without the name of Egypt stays when it is one close step from one that has it, or stands on the list made by hand', () => {
  const list = [
    { id: 'person/sultan', summary: { en: 'A sultan of Egypt' }, relations: [{ type: 'parent_of', target: 'person/son' }, { type: 'mentioned_in', target: 'work/far' }] },
    { id: 'person/son', summary: { en: 'He ruled at Hama' }, relations: [{ type: 'parent_of', target: 'person/grandson' }] },
    { id: 'person/grandson', summary: { en: 'He ruled at Hama too' } },
    { id: 'work/far', summary: { en: 'A book' } },
    { id: 'event/life', summary: { en: 'He set out' }, relations: [{ type: 'had_participant', target: 'person/sultan' }] },
    { id: 'person/chosen', summary: { en: 'A caliph' } },
    { id: 'person/chance', summary: { en: 'He was no poet of Egypt' } },
  ];
  const stay = aboutEgypt(list, names, new Set(['person/chosen']), new Set(['person/chance']));
  assert.deepEqual([...stay].sort(), ['event/life', 'person/chosen', 'person/son', 'person/sultan']);
});

test('family and teachers carry a reason over only from a person who is of Egypt by birth, death, home, state or office', () => {
  const entity = (q: string, en: string, c: Record<string, unknown[]>): WdEntity => ({ q, en, sl: {}, nsl: 1, c: { P31: ['Q5'], ...c } });
  const labels = new Map(Object.entries({ Q79: { en: 'Egypt' }, Q85: { en: 'Cairo' }, Q858: { en: 'Syria' }, Q500: { en: 'Cairo University' } }));
  const student = entity('Q1', 'A linguist of Aleppo', { P27: ['Q858'], P69: ['Q500'], P802: ['Q2'] });
  const pupil = entity('Q2', 'His pupil', { P27: ['Q858'] });
  const teacher = entity('Q3', 'A teacher', { P27: ['Q79'], P802: ['Q4'] });
  const his = entity('Q4', 'A pupil of the teacher', {});
  const b = belonging({ ...belongFile(), keep: [], out: [], lower: [], first: [] }, [student, pupil, teacher, his], (q) => labels.get(q), new Set(), new Set());
  assert.ok(b.why(student, 'person'));
  assert.equal(b.why(pupil, 'person'), undefined);
  assert.match(b.why(his, 'person')!, /A teacher/);
});

const row = { im: 'person/a', label: 'A', tie: 'He studied in Cairo.', says: 'رحل إلى القاهرة' };
const office = { offices: ['topic/emperor'], years: [-30, 641] as [number, number], tie: 'Egypt was a province.', src: { id: 'source/book', loc: 'p. 1' } };
const file = (over: Partial<TiesFile>): TiesFile => ({ about: '', offices: [], books: [], im: [], ...over });
const rec = (over: Record<string, unknown> = {}) => ({ label: 'A', facts: [{ k: 'occupation', v: 'judge', s: 0 }] as Fact[], rel: [], src: [{ id: 'source/islam-museum' }] as Src[], ...over }) as Parameters<typeof addTies>[0];

test('the line stands first among the facts, with its source; the words of the row must stand in the record', () => {
  const r = rec();
  assert.deepEqual(addTies(r, { im: 'person/a', label: 'A' }, { summary: { ar: 'ثم رَحَلَ إلى القاهرة' } }, file({ im: [row] })), [row]);
  assert.deepEqual(r.facts[0], { k: TIE, v: 'He studied in Cairo.', s: 0 });
  assert.throws(() => addTies(rec(), { im: 'person/a', label: 'A' }, { summary: { ar: 'ولد بدمشق' } }, file({ im: [row] })), /does not hold the words/);
  assert.throws(() => addTies(rec(), { im: 'person/a', label: 'B' }, {}, file({ im: [row] })), /expects the label/);
});

test('an office gives its line only for the years in which its holders ruled Egypt', () => {
  const tie = (rel: unknown[], more = {}) => { const r = rec({ rel, ...more }); addTies(r, { wikidata: 'Q1', label: 'A' }, undefined, file({ offices: [office] })); return r.facts.find((x) => x.k === TIE)?.v; };
  assert.equal(tie([['held_office', 'topic/emperor', { from: 69, to: 79 }]]), 'Egypt was a province.');
  assert.equal(tie([['held_office', 'topic/emperor', { from: 700, to: 720 }]]), undefined);
  assert.equal(tie([['held_office', 'topic/other', { from: 69, to: 79 }]]), undefined);
  // An office with no year is held in the last years of the life.
  assert.equal(tie([['held_office', 'topic/emperor', {}]], { end: { y: 283 } }), 'Egypt was a province.');
  assert.equal(tie([['held_office', 'topic/emperor', {}]], { end: { y: 660 } }), undefined);
  const r = rec({ rel: [['held_office', 'topic/emperor', { from: 69, to: 79 }]] });
  addTies(r, { wikidata: 'Q1', label: 'A' }, undefined, file({ offices: [office] }));
  assert.deepEqual(r.src[r.facts[0]!.s!], { id: 'source/book', loc: 'p. 1' });
});

test('schema/ties.json: a row is one plain sentence with its evidence, and the records show it', () => {
  const f = tiesFile();
  const all = [...f.offices, ...f.books, ...f.im];
  for (const r of all) {
    assert.match(r.tie, /^\p{Lu}.*\.$/u, r.tie);
    assert.ok(r.tie.length <= 170, r.tie);
  }
  for (const r of f.books) assert.ok(r.src.id && r.src.loc && r.says, r.label);
  assert.equal(new Set([...f.books, ...f.im].map((r) => ('wikidata' in r && r.wikidata) || (r as { im?: string }).im)).size, f.books.length + f.im.length);
  const byIm = new Map<string, string[]>();
  let lines = 0;
  for (const r of allRecords(['person'])) {
    const v = (r.facts ?? []).filter((x) => x.k === TIE).map((x) => String(x.v));
    lines += v.length;
    for (const k of [r.ext?.im, r.ext?.wikidata]) if (k && v.length) byIm.set(k, v);
  }
  for (const r of f.im) assert.ok(byIm.get(r.im)?.includes(r.tie), r.im);
  for (const r of f.books) assert.ok(byIm.get((r.im ?? r.wikidata)!)?.includes(r.tie), r.label);
  assert.ok(lines > f.im.length + f.books.length);
});
