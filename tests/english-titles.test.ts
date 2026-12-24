// The English titles of pictures and objects whose title at the source is in another language.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { englishTitle, englishTitles, sourceTitle, titleOf, titleProblems, type EnglishTitle } from '../tools/ingest/lib/english-titles.ts';
import { readJsonl } from '../tools/ingest/lib/jsonl.ts';
import { DATA } from '../tools/ingest/lib/paths.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const records = new Map<string, Rec>();
for (const cls of ['media', 'object']) {
  for (const f of readdirSync(join(DATA, cls))) {
    if (f.endsWith('.jsonl')) for (const r of readJsonl<Rec>(join(DATA, cls, f))) records.set(r.id, r);
  }
}

test('a record of the table gets its English title and keeps the title of the source, once', () => {
  const table = new Map<string, EnglishTitle>([
    ['media/commons-1', { id: 'media/commons-1', lang: 'fr', en: 'Karnak: the avenue of rams' }],
    ['media/commons-2', { id: 'media/commons-2', lang: 'de', en: 'A seller of mummies', own: true }],
    ['object/a', { id: 'object/a', lang: 'fr', en: 'Head of a queen' }],
  ]);
  const cut = { id: 'media/commons-1', label: 'Karnak. Avenue des Béliers, vue prise du côté…', desc: 'Karnak. Avenue', src: [{ loc: 'File:Karnak. Avenue des Béliers, vue prise du côté du Nil.jpg' }] };
  englishTitle(cut, table);
  englishTitle(cut, table);
  assert.deepEqual([cut.label, cut.desc, (cut as unknown as Rec).names], ['Karnak: the avenue of rams', 'Karnak: the avenue of rams', [{ t: 'Karnak. Avenue des Béliers, vue prise du côté du Nil', lang: 'fr' }]]);
  const own = { id: 'media/commons-2', label: 'Mumienhändler', desc: 'A dozing mummy dealer.' };
  englishTitle(own, table);
  assert.equal(own.desc, 'A dozing mummy dealer.');
  const object = { id: 'object/a', label: 'Tête de reine', desc: 'Limestone.', names: [{ t: 'رأس ملكة', lang: 'ar' }] };
  englishTitle(object, table);
  assert.equal(object.desc, 'Limestone.', 'an object keeps its own description');
  assert.deepEqual(object.names.map((n) => n.lang), ['fr', 'ar']);
  const other = { id: 'object/b', label: 'Bowl' };
  englishTitle(other, table);
  assert.deepEqual(other, { id: 'object/b', label: 'Bowl' });
  // The picture of a later object takes the entry of its object.
  assert.equal(titleOf('media/later-met-7', new Map([['object/met-7', { id: 'object/met-7', lang: 'fr', en: 'Philae' }]]))?.en, 'Philae');
  assert.equal(titleOf('media/met-7', new Map([['object/met-7', { id: 'object/met-7', lang: 'fr', en: 'Philae' }]])), undefined);
});

test('a title that was cut is made whole from the name of the file or from the description', () => {
  assert.equal(sourceTitle({ label: 'Vue de Thèbes' }), 'Vue de Thèbes');
  assert.equal(sourceTitle({ label: "Supplément à l'ordre du jour, du…", desc: "Ephemera: Supplément à l'ordre du jour, du 27 thermidor" }), "Supplément à l'ordre du jour, du 27 thermidor");
  assert.equal(sourceTitle({ label: 'Etwas ganz anderes…', desc: 'A bowl' }), 'Etwas ganz anderes…');
});

test('the table is in order, and each entry names a record of the museum that has the title', () => {
  const titles = [...englishTitles().values()];
  assert.ok(titles.length > 250);
  assert.deepEqual(titleProblems(titles), []);
  assert.equal(titleProblems([{ id: 'place/cairo', lang: 'en', en: ' x' }, { id: 'place/cairo', lang: 'fr', en: 'y'.repeat(91) }]).length, 6);
  // A caption by hand for a file whose English title does not say what the picture shows: "en" and "cap" go together.
  assert.deepEqual(titleProblems([{ id: 'media/commons-1', lang: 'en', en: 'Zahi Hawass speaks in Cairo', cap: true }]), []);
  assert.equal(titleProblems([{ id: 'media/commons-1', lang: 'en', en: 'x' }, { id: 'media/commons-2', lang: 'fr', en: 'x', cap: true }]).length, 2);
  for (const t of titles) {
    const r = records.get(t.id);
    assert.ok(r, `${t.id} is no record`);
    assert.equal(r.label, t.en, t.id);
    assert.ok(r.names?.some((n) => n.lang === t.lang), `${t.id} has lost the title of its source`);
  }
});

// Words that an English title does not have. "Fragment", "statuette", "temple" and "die" (of a game) are English too; "el", "la" and
// "Mit" stand in names of Egypt.
const FOREIGN: Record<string, RegExp> = {
  Dutch: /(?<![\p{L}-])(het|van|een|gezicht|bij|uit|graven|tempel|zuil\w*|piramides|foto|en|op|te)(?![\p{L}])/giu,
  French: /(?<![\p{L}-])(le|les|du|des|et|vue|avec|dans|aux|sur|une|tombeau\w*|grande|homme|femme|tête|stèle|musée|chapelle|chambre)(?![\p{L}-])/giu,
  German: /(?<![\p{L}-])(der|das|und|mit(?! ghamr| rahina)|von|über|ägypten|gräber|für|aus)(?![\p{L}-])/giu,
  Latin: /(?<![\p{L}-])(liber|libri|quatuor|quorum|aegypti|ægyptiorum)(?![\p{L}])/giu,
};
const ENGLISH = /(?<!\p{L})(the|of|and|in|with|from|at|on|by|for|a)(?!\p{L})/giu;

test('no picture and no object has a caption in another language', () => {
  const found: string[] = [];
  for (const r of records.values()) {
    const english = r.label.match(ENGLISH)?.length ?? 0;
    for (const [language, words] of Object.entries(FOREIGN)) {
      const n = r.label.match(words)?.length ?? 0;
      if (n >= 1 && n > english) { found.push(`${r.id}: ${r.label} (${language})`); break; }
    }
  }
  assert.deepEqual(found, [], 'write an English title in schema/english-titles.json, then run tools/ingest/retidy.ts');
});
