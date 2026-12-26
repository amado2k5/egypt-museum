// The entities that the words of the hard block (blocked.ts) cannot find, because their own words do not name what they are
// tied to: a person whom the source calls "military officer", a party that is the political arm of a listed organisation.
// Somebody read an account of each one and left it out.
//
// schema/read-out.json names none of them. It holds the SHA-256 of the Wikidata id and of the id of the record, so that the
// public repository has no list of such people, and no tool prints one.
//
//   printf 'Q1\nperson/example\n' | node tools/safety/read-out.ts --add
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FILE = new URL('../../schema/read-out.json', import.meta.url);
type File = { about: string; sha256: string[] };
const file = JSON.parse(readFileSync(FILE, 'utf8')) as File;
const LIST: ReadonlySet<string> = new Set(file.sha256);

export const codeOf = (id: string): string => createHash('sha256').update(id).digest('hex');

/** Whether a Wikidata id, or the id of a record, was read and left out under the hard block. */
export const readOut = (id: string, list: ReadonlySet<string> = LIST): boolean => list.has(codeOf(id));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes('--add')) {
  const ids = readFileSync(0, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
  file.sha256 = [...new Set([...file.sha256, ...ids.map(codeOf)])].sort();
  writeFileSync(FILE, `${JSON.stringify(file, null, 2)}\n`);
  console.log(`${file.sha256.length} codes`);
}
