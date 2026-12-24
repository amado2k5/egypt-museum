#!/usr/bin/env node
// Checks the links of prose files against the records, without a build.
// Use: node tools/dev/prose-links.mjs content/en/period/fatimid.md [more files]
// A link `/person/saladin/` is good when `data/` holds the record `person/saladin`. The check `links` on a full
// build says the same and more; this tool is for a writer who must not wait for a full build.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const files = process.argv.slice(2);
if (!files.length) { console.error('Give one or more prose files.'); process.exit(2); }

/** Every internal link of a Markdown text: the address and the words of the link. */
function linksOf(text) {
  return [...text.matchAll(/\[([^\]]+)\]\((\/[^)\s]*)\)/g)].map((m) => ({ words: m[1], href: m[2] }));
}

const wanted = new Map();
for (const file of files) for (const l of linksOf(readFileSync(file, 'utf8'))) {
  const m = /^\/([a-z]+)\/([a-z0-9-]+)\/$/.exec(l.href);
  wanted.set(`${file}\t${l.href}`, { file, ...l, id: m ? `${m[1]}/${m[2]}` : null });
}

const ids = new Map();
for (const cls of new Set([...wanted.values()].filter((w) => w.id).map((w) => w.id.split('/')[0]))) {
  let dir;
  try { dir = readdirSync(join(ROOT, 'data', cls)); } catch { continue; }
  for (const f of dir) if (f.endsWith('.jsonl')) {
    for (const m of readFileSync(join(ROOT, 'data', cls, f), 'utf8').matchAll(/^\{"id":"([^"]+)"(?:,"kind":"[^"]*")?,"label":"((?:[^"\\]|\\.)*)"/gm)) ids.set(m[1], m[2]);
  }
}

let bad = 0;
for (const w of wanted.values()) {
  if (!w.id) { console.log(`BAD   ${w.file}: "${w.words}" links to ${w.href}, which is not the address of a record`); bad++; continue; }
  if (!ids.has(w.id)) { console.log(`BAD   ${w.file}: "${w.words}" links to ${w.href}; no record ${w.id}`); bad++; continue; }
  console.log(`ok    ${w.href}  "${w.words}" is the record "${ids.get(w.id)}"`);
}
for (const file of files) {
  const count = new Map();
  for (const l of linksOf(readFileSync(file, 'utf8'))) count.set(l.href, (count.get(l.href) ?? 0) + 1);
  for (const [href, n] of count) if (n > 1) console.log(`TWICE ${file}: ${href} is linked ${n} times`);
}
console.log(bad ? `\n${bad} link(s) lead to no record.` : '\nEvery link leads to a record.');
process.exit(bad ? 1 : 0);
