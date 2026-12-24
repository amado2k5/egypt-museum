// Prints what the page /time/rulers/ shows, read from the records with the functions of the page itself.
// The numbers of docs/engineering/14-calendar.md come from this tool.
//
//   node tools/dev/rulers.ts                 the table by chapter: rows with years, rows with no years, gaps
//   node tools/dev/rulers.ts --rows          every row, chapter by chapter (tab-separated)
//   node tools/dev/rulers.ts --find <words>  the rows of the people whose name or id has these words
//   node tools/dev/rulers.ts --doubt         rows of a person whose own description has a word of doubt
import { reignWords, ruleYears, yearsWords, type Reign } from '../../site/lib/calendar.ts';
import { load } from '../../site/lib/store.ts';
import { rulersOf } from '../../site/templates/calendar.ts';

const args = process.argv.slice(2);
const store = load();
const { got, reigns, rules } = rulersOf(store);
const person = (x: Reign) => store.byId.get(x.person)!;
const officeOf = (x: Reign) => (x.via === 'ruler_of' ? `ruler of ${x.officeId}` : x.kind === 'word' ? `named "${x.office}"` : x.office);
const line = (chapter: string, x: Reign) => [chapter, reignWords(x) || '(no years)', x.person, person(x).label,
  officeOf(x), x.house ?? '', person(x).own === 'im' ? 'im' : '', (person(x).desc ?? '').slice(0, 90)].join('\t');

if (args[0] === '--find') {
  const words = args.slice(1).map((w) => w.toLowerCase());
  const hit = (id: string, label: string) => words.every((w) => `${id} ${label}`.toLowerCase().includes(w));
  const people = (store.byClass.get('person') ?? []).filter((r) => hit(r.id, r.label));
  for (const p of people) {
    const mine = reigns.filter((x) => x.person === p.id);
    if (!mine.length) console.log(`${p.id}\t${p.label}\tNO ROW`);
    for (const x of mine) console.log(line('', x));
  }
  process.exit(0);
}

if (args[0] === '--doubt') {
  const re = new RegExp(`\\b(${rules.doubt.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
  for (const x of reigns) if (re.test(person(x).desc ?? '')) console.log(line('', x));
  process.exit(0);
}

const counted = new Set<Reign>(got.unplaced);
const table: string[] = [];
let places = 0;
let gapRows = 0;
for (const c of got.chapters) {
  const ch = store.chapters.find((x) => x.id === c.id)!;
  const dated = c.rows.filter((r) => r.reign);
  const undated = c.undated.reduce((n, [, l]) => n + l.length, 0);
  for (const r of dated) counted.add(r.reign!);
  for (const [, l] of c.undated) for (const x of l) counted.add(x);
  places += dated.length;
  gapRows += c.gaps.length;
  const gaps = c.gaps.length ? c.gaps.map(([a, b]) => yearsWords(a, b)).join('; ')
    : dated.length ? 'none' : undated ? 'no row has years' : 'no record of a ruler';
  table.push(`| ${ch.n} ${ch.label} | ${dated.length} | ${undated} | ${gaps} |`);
  if (args[0] === '--rows') {
    for (const r of c.rows) console.log(r.reign ? line(String(ch.n), r.reign) : `${ch.n}\tGAP ${yearsWords(r.gap![0], r.gap![1])}`);
    for (const [, l] of c.undated) for (const x of l) console.log(line(String(ch.n), x));
  }
}
if (args[0] === '--rows') {
  for (const x of got.unplaced) console.log(line('none', x));
  process.exit(0);
}
const withYears = [...counted].filter((x) => ruleYears(x) !== undefined).length;
console.log('| Chapter | Rows with years | Rows with no years | Years with no ruler on record |');
console.log('|---|---|---|---|');
console.log(table.join('\n'));
console.log(`\nrows ${counted.size}; rows with years ${withYears}; rows with no years ${counted.size - withYears}; ` +
  `places of a row with years ${places}; gap rows ${gapRows}; rows that find no chapter ${got.unplaced.length}; people ${new Set([...counted].map((x) => x.person)).size}`);
