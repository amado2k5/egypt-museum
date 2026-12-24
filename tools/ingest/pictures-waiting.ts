// Moves the pictures that waited for the harvest into the lists by hand.
//
//   python3 scripts/commons.py --titles schema/pictures-waiting.json --set hand-picked --pause 5   # fetches them
//   node tools/ingest/pictures-waiting.ts [--dry]                                                  # moves those that are there
//
// Wikimedia Commons can refuse a harvest ("429 too many requests"). The choice of a picture took a look and a reason, and both
// would be lost. So `schema/pictures-waiting.json` keeps the pictures that were chosen and not fetched, with the caption, the
// reason and, where one is needed, the word on the United States. When the file of an entry is in the harvest, this tool writes
// the entry into `add` of schema/picture-links.json, into schema/english-titles.json and into schema/commons-us-grounds.json.
// The steps after it are in docs/engineering/13-media.md, section 12.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TITLES_FILE, titleProblems, type EnglishTitle } from './lib/english-titles.ts';
import { usGroundProblems, type UsGrounds } from './lib/commons-media.ts';
import { ROOT, RAW } from './lib/paths.ts';
import { addedProblems, readWaiting, REFUSED_FILE, WAITING_FILE, type Added } from './lib/pictures.ts';

const GROUNDS_FILE = join('schema', 'commons-us-grounds.json');
const SAYS_NOTHING = 'the title at the source does not say enough on what the picture shows';
const read = <T>(file: string): T => JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as T;
/** The lists of the repository have one entry a line, so that a change can be read. */
function write(file: string, v: object, pad: number): void {
  const one = ' '.repeat(pad), two = ' '.repeat(pad * 2);
  const line = (x: unknown): string => Array.isArray(x) ? `[${x.map(line).join(', ')}]`
    : x && typeof x === 'object' ? `{${Object.entries(x).map(([k, y]) => `${JSON.stringify(k)}: ${line(y)}`).join(', ')}}` : JSON.stringify(x);
  const text = Object.entries(v).map(([k, x]) => `${one}${JSON.stringify(k)}: ${Array.isArray(x) && x.length ? `[\n${x.map((e) => two + line(e)).join(',\n')}\n${one}]` : JSON.stringify(x)}`).join(',\n');
  const out = `{\n${text}\n}\n`;
  if (JSON.stringify(JSON.parse(out)) !== JSON.stringify(v)) throw new Error(`${file}: the text that was made does not hold the same data`);
  writeFileSync(join(ROOT, file), out);
}

const dry = process.argv.includes('--dry');
const COMMONS = join(RAW, 'images', 'commons');
const sets = readdirSync(COMMONS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(COMMONS, d.name));
const there = (img: string) => sets.some((s) => existsSync(join(s, `${img.slice('media/commons-'.length)}.json`)));

const waiting = readWaiting();
const come = waiting.chosen.filter((e) => there(e.img));
const links = read<{ add: Added[] }>(REFUSED_FILE);
const titles = read<{ titles: EnglishTitle[] }>(TITLES_FILE);
const grounds = read<UsGrounds>(GROUNDS_FILE);
const by = <T>(key: (x: T) => string) => (a: T, b: T) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
for (const e of come) {
  // A new choice stands before an older one of the same record.
  if (!links.add.some((x) => x.id === e.id && x.img === e.img)) links.add.unshift({ id: e.id, img: e.img, why: e.why });
  if (e.caption) titles.titles = [...titles.titles.filter((t) => t.id !== e.img), { id: e.img, lang: e.lang!, en: e.caption, ...(e.lang === 'en' ? { why: SAYS_NOTHING } : {}) }];
  if (e.us) grounds.grounds = [...grounds.grounds.filter((g) => g.id !== e.img), { id: e.img, why: e.us }];
}
links.add.sort(by((x) => x.id));
titles.titles.sort(by((x) => x.id));
grounds.grounds.sort(by((x) => x.id));
waiting.chosen = waiting.chosen.filter((e) => !come.includes(e));
const problems = [...addedProblems(links), ...titleProblems(titles.titles), ...usGroundProblems(grounds)];
if (problems.length) throw new Error(problems.join('\n'));
if (!dry && come.length) {
  write(REFUSED_FILE, links, 2);
  write(TITLES_FILE, titles, 1);
  write(GROUNDS_FILE, grounds, 2);
  write(WAITING_FILE, waiting, 2);
}
console.log(`${come.length} pictures ${dry ? 'would move' : 'moved'} into the lists; ${waiting.chosen.length} wait for the harvest, and ${waiting.look.length} records have files that nobody has looked at.`);
