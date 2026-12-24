// The names of kings in hieroglyphs. Output: derived/names/royal-00.jsonl (one line for each person record
// that has names) and derived/names/royal-report.json (the counts, and what did not join and why).
//
//   node tools/ingest/royal-names.ts [--dry]
//
// Input:
// - tests/fixtures/hiero/wikipedia-royal-names.jsonl: the <hiero> strings of the infoboxes of the English
//   Wikipedia articles on the kings, each with its article and revision (CC BY-SA 4.0; made by
//   tools/hiero/fetch-royal-names.py);
// - $EGYPT_WORK/wd/compact.jsonl: the harvested Wikidata entities; `sl.en` is the title of the English page;
// - data/person/*.jsonl: the person records; `ext.wikidata` is the entity of a record.
//
// An article joins a person record when its title is the English page of exactly one entity that exactly one
// person record carries. The tool does not write into the person shards: the generator reads the derived file.
// - tests/fixtures/hiero/wikipedia-royal-readings.jsonl: the text beside the strings in the same infoboxes, at the
//   same revisions (made by tools/hiero/fetch-royal-readings.py). lib/royal-readings.ts takes the reading, the
//   transliteration and the meaning of a name from it, when the lines of the text can be told apart.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { signsIn } from '../../site/lib/hiero/render.ts';
import { readJsonl } from './lib/jsonl.ts';
import { DATA, ROOT, WORK } from './lib/paths.ts';
import { byArticle, joinArticle, KINDS, namesOfArticle, prefixStrings, royalLine, type ArticleNames, type FixtureRow } from './lib/royal-names.ts';
import { readingsOf, type ReadingRow } from './lib/royal-readings.ts';
import type { Rec } from './lib/types.ts';

const FIXTURE = 'tests/fixtures/hiero/wikipedia-royal-names.jsonl';
const READINGS = 'tests/fixtures/hiero/wikipedia-royal-readings.jsonl';
const OUT_DIR = join(ROOT, 'derived', 'names');
const dry = process.argv.includes('--dry');

const rows = [...readJsonl<FixtureRow>(join(ROOT, FIXTURE))];
const articles = byArticle(rows);
const readingRows = Map.groupBy(readJsonl<ReadingRow>(join(ROOT, READINGS)), (r) => r.article);
for (const [article, list] of readingRows) {
  const revision = articles.get(article)?.[0].revision;
  if (list.some((r) => r.revision !== revision)) throw new Error(`"${article}": the readings and the signs are of two revisions; run tools/hiero/fetch-royal-readings.py again`);
}
const prefixes = prefixStrings(rows);

// The entities whose English page is one of the articles.
const entities = new Map<string, string[]>();
for (const e of readJsonl<{ q: string; sl?: Record<string, string> }>(join(WORK, 'wd', 'compact.jsonl'))) {
  const title = e.sl?.en;
  if (title === undefined || !articles.has(title)) continue;
  const l = entities.get(title);
  if (l) l.push(e.q); else entities.set(title, [e.q]);
}
// The records of each entity, from every class: an entity that is a record of another class is "not a person".
const records = new Map<string, string[]>();
for (const cls of readdirSync(DATA).sort()) {
  for (const file of readdirSync(join(DATA, cls)).filter((f) => f.endsWith('.jsonl')).sort()) {
    for (const rec of readJsonl<Rec>(join(DATA, cls, file))) {
      const q = rec.ext?.wikidata;
      if (!q) continue;
      const l = records.get(q);
      if (l) l.push(rec.id); else records.set(q, [rec.id]);
    }
  }
}

const lines: { id: string; a: ArticleNames }[] = [];
const notJoined: { article: string; why: string; detail: string; strings: number }[] = [];
const noName: string[] = [];
const taken = new Map<string, string>();
for (const [article, list] of [...articles].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
  const a = namesOfArticle(list, prefixes);
  const joined = joinArticle(article, entities, records);
  if ('why' in joined) { notJoined.push({ article, why: joined.why, detail: joined.detail, strings: list.length }); continue; }
  if (taken.has(joined.id)) throw new Error(`${joined.id} is the record of two articles: "${taken.get(joined.id)}" and "${article}"`);
  taken.set(joined.id, article);
  if (!a.names.length) noName.push(article);
  lines.push({ id: joined.id, a });
}
lines.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));

const shown = lines.filter((l) => l.a.names.length);
const readings = (article: string) => readingsOf(readingRows.get(article) ?? []);
// The kinds of names on the plates, and how many of them have a reading.
const plates = shown.flatMap((l) => { const read = readings(l.a.article); return [...new Set(l.a.names.map((n) => n.kind))].map((k) => read[k]); });
const names = shown.flatMap((l) => l.a.names);
const count = <T extends string>(list: T[]) => Object.fromEntries([...new Set(list)].sort().map((k) => [k, list.filter((x) => x === k).length]));
const refused = lines.flatMap((l) => l.a.refused.map((r) => ({ id: l.id, article: l.a.article, ...r })));
const skipped = lines.flatMap((l) => l.a.skipped);
const signs = new Set(names.flatMap((n) => signsIn(n.text)));
const dates = rows.map((r) => r.timestamp.slice(0, 10)).sort();
const report = {
  about: 'Made by tools/ingest/royal-names.ts. Do not edit by hand.',
  fixture: { file: FIXTURE, strings: rows.length, articles: articles.size, firstRevision: dates[0], lastRevision: dates[dates.length - 1] },
  joined: { articles: lines.length, records: shown.length, names: names.length },
  namesByKind: Object.fromEntries(KINDS.map((k) => [k, names.filter((n) => n.kind === k).length])),
  readings: { namesShown: plates.length, withReading: plates.filter((x) => x?.say).length, withTransliteration: plates.filter((x) => x?.tl).length, withMeaning: plates.filter((x) => x?.means).length },
  recordsByKind: Object.fromEntries(KINDS.map((k) => [k, shown.filter((l) => l.a.names.some((n) => n.kind === k)).length])),
  frames: { fromTheCode: names.filter((n) => !n.frame && n.mdc.includes('<')).length, cartoucheOfTheTemplate: names.filter((n) => n.frame === 'cartouche').length, serekhOfTheTemplate: names.filter((n) => n.frame === 'serekh').length, none: names.filter((n) => !n.frame && !n.mdc.includes('<')).length },
  namesWithWarnings: names.filter((n) => n.warnings?.length).length,
  signsInUse: signs.size,
  skipped: count(skipped.map((s) => s.why)),
  refused,
  joinedWithNoName: noName,
  notJoined: { articles: notJoined.length, strings: notJoined.reduce((n, x) => n + x.strings, 0), byReason: count(notJoined.map((x) => x.why)), list: notJoined },
};

if (!dry) {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'royal-00.jsonl'), shown.map((l) => royalLine(l.id, l.a, readings(l.a.article))).join('\n') + '\n');
  writeFileSync(join(OUT_DIR, 'royal-report.json'), JSON.stringify(report, null, 1) + '\n');
}
console.log(`royal names: ${rows.length} strings of ${articles.size} articles${dry ? ' (not written)' : ''}`);
console.log(`  joined: ${lines.length} articles; ${shown.length} person records have ${names.length} names (${KINDS.map((k) => `${k} ${report.namesByKind[k]}`).join(', ')})`);
console.log(`  frames: ${report.frames.fromTheCode} in the code, ${report.frames.cartoucheOfTheTemplate} cartouches and ${report.frames.serekhOfTheTemplate} serekhs of the template, ${report.frames.none} with no frame`);
console.log(`  refused by the converter: ${refused.length}; not a name: ${skipped.length}; joined articles with no name: ${noName.length}`);
console.log(`  not joined: ${notJoined.length} articles with ${report.notJoined.strings} strings (${Object.entries(report.notJoined.byReason).map(([k, n]) => `${k} ${n}`).join(', ')})`);
console.log(`  ${signs.size} signs are in use in the names`);
