// The line under a name, and the names that stand large on a page: no years of a life beside a date of the record, no line
// of numbers only, no title of an article for a name, no Latin spelling for Egyptian (chronology.ts, jsonl.ts, values.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addNote, longLife, otherYearInDescription, withoutLifeYears } from '../tools/ingest/lib/chronology.ts';
import { allRecords, unfitDescription } from '../tools/ingest/lib/jsonl.ts';
import { isNoGenre, nativeName, titleOfALife } from '../tools/ingest/lib/values.ts';

const y = (n: number, p?: string) => ({ y: n, ...(p ? { p } : {}) }) as Parameters<typeof withoutLifeYears>[1];

test('the years of a life go from the line of a person who has a date; the years of a reign stay', () => {
  const cut = (d: string, s?: number, e?: number) => withoutLifeYears(d, s === undefined ? undefined : y(s), e === undefined ? undefined : y(e));
  assert.equal(cut('Egyptian actress (1901–1983)', 1903, 1983), 'Egyptian actress');
  assert.equal(cut('Egyptian actor (born 1940)', 1945), 'Egyptian actor');
  assert.equal(cut('Roman general (106–48 BCE)', -106, -48), 'Roman general');
  assert.equal(cut('King of the Ptolemaic dynasty (209–179 B.C.)', -210, -180), 'King of the Ptolemaic dynasty');
  assert.equal(cut('1868-1919, Egyptian politician', 1868, 1919), 'Egyptian politician');
  assert.equal(cut('Palestinian historian, 1944-2004', 1944, 2004), 'Palestinian historian');
  assert.equal(cut('Egyptian pharaoh (1000–0874)', -1000, -874), 'Egyptian pharaoh');
  // An office, a span that is far from the life, and a record without a date keep their years.
  assert.equal(cut('Roman emperor (69–79)', 9, 79), 'Roman emperor (69–79)');
  assert.equal(cut('Minister of finance (1951–1952)', 1899, 1970), 'Minister of finance (1951–1952)');
  assert.equal(cut('Egyptian actress (1901–1983)'), 'Egyptian actress (1901–1983)');
});

test('the year in the line of the source that differs from its statement is found; a reign is no life', () => {
  assert.deepEqual(otherYearInDescription('Egyptian actress (1901–1983)', y(1903), y(1983)), { at: 'start', year: 1901 });
  assert.deepEqual(otherYearInDescription('Egyptian actress (1901–1983)', y(1901), y(1985)), { at: 'end', year: 1983 });
  assert.equal(otherYearInDescription('Founder of an empire (1370–1405)', y(1336), y(1405)), undefined);
  assert.equal(longLife(y(348), y(466)), 'the two dates of the source make a life of 118 years');
  assert.equal(longLife(y(348), y(420)), undefined);
  assert.equal(longLife(y(348, 'century'), y(466)), undefined);
  assert.equal(addNote({ y: 1, note: 'a' }, 'b').note, 'a; b');
  assert.equal(addNote({ y: 1 }, 'b').note, 'b');
});

test('a line of numbers only is no line', () => {
  for (const d of ['1967–1975', '(1936-1995)', '29201251802071', 'born 1361 or 1362, died 1424', 'c. 1200 BCE', '(1902 – ?)']) assert.ok(unfitDescription('event/x', d), d);
  for (const d of ['1967 war', 'Battle of 1798', 'Film of 1967', 'King of the 5th dynasty']) assert.equal(unfitDescription('event/x', d), false, d);
});

test('the title of an article about a life is no name of the person', () => {
  for (const n of ['سيرة ويني الذاتية', 'مقتل مروة الشربيني', 'اغتيال أمين عثمان', 'حرب التوحيد المصرية', 'Death of Khaled Mohamed Saeed']) assert.ok(titleOfALife(n), n);
  for (const n of ['حياة الفهد', 'ويني', 'حربي الحمداني', 'وفاء عامر', 'Deathfield', 'سيد درويش']) assert.equal(titleOfALife(n), false, n);
});

test('an Egyptian name in Latin letters is a variant without a language for a person or a deity, and a transliteration for a word', () => {
  assert.deepEqual(nativeName('person', 'Neb-Jeperu-Ra', 'egy'), { lang: 'und-Latn', type: 'variant' });
  assert.deepEqual(nativeName('deity', 'Sacmis', 'egy'), { lang: 'und-Latn', type: 'variant' });
  assert.deepEqual(nativeName('topic', 'r n km.t', 'egy'), { lang: 'egy-Latn', type: 'native' });
  assert.deepEqual(nativeName('person', '𓅃𓂋', 'egy'), { lang: 'egy', type: 'native' });
  assert.deepEqual(nativeName('person', 'محمد', 'ar'), { lang: 'ar', type: 'native' });
});

test('a genre that says nothing of the work itself is not printed', () => {
  for (const v of ['LGBT-related film', 'erotic literature']) assert.ok(isNoGenre(v), v);
  for (const v of ['drama film', 'novel', 'gayageum music']) assert.equal(isNoGenre(v), false, v);
});

test('the records keep these rules, and every citation in a text of islam.museum has its source', () => {
  const sources = new Set<string>();
  const all = [];
  for (const r of allRecords()) { if (r.id.startsWith('source/')) sources.add(r.id); all.push(r); }
  const bad: string[] = [];
  for (const r of all) {
    const desc = r.desc ?? '';
    if (desc && unfitDescription(r.id, desc)) bad.push(`${r.id}: "${desc}"`);
    const cls = r.id.slice(0, r.id.indexOf('/'));
    for (const n of r.names ?? []) {
      if (cls === 'person' && r.own !== 'im' && titleOfALife(n.t)) bad.push(`${r.id}: a title for a name, "${n.t}"`);
      if ((cls === 'person' || cls === 'deity') && n.lang === 'egy' && /\p{Script=Latin}/u.test(n.t)) bad.push(`${r.id}: "${n.t}" is not Egyptian`);
    }
    if (cls === 'person' && r.own !== 'im' && desc && r.src[0]?.id === 'source/wikidata' && withoutLifeYears(desc, r.start, r.end) !== desc) bad.push(`${r.id}: "${desc}"`);
    const text = `${desc} ${String((r.x as { summary?: string } | undefined)?.summary ?? '')}`;
    for (const [, slug] of text.matchAll(/\{cite:([a-z0-9-]+)/g)) if (slug !== 'quran' && !sources.has(`source/${slug}`)) bad.push(`${r.id}: no source record for {cite:${slug}}`);
  }
  assert.deepEqual(bad, []);
});
