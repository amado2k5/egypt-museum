// The bare name of a prophet, or of a Companion whom everybody knows by one name, belongs to that person (decision D267).
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readJsonl } from '../tools/ingest/lib/jsonl.ts';
import { DATA } from '../tools/ingest/lib/paths.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';

const HOLY = new Set(`adam idris enoch nuh noah hud salih ibrahim abraham lut lot ismail ishmael ishaq isaac yaqub jacob yusuf joseph ayyub job shuayb jethro
  musa moses harun aaron dawud david sulayman solomon ilyas elijah alyasa elisha yunus jonah zakariyya zechariah yahya john isa jesus muhammad samuel daniel
  jeremiah ezekiel isaiah maryam mary jibril gabriel mikail michael peter mark uthman bilal khadija aisha fatima`.split(/\s+/));
const bare = (s: string) => s.normalize('NFKD').replace(/[^A-Za-z ]/g, '').toLowerCase().trim();

test('a person with the bare name of a prophet or a Companion is a record of islam.museum, or is never shown in a picture', () => {
  const wrong: string[] = [];
  for (const f of readdirSync(join(DATA, 'person')).sort()) {
    for (const r of readJsonl<Rec>(join(DATA, 'person', f))) {
      if (HOLY.has(bare(r.label)) && r.own !== 'im' && !r.flags?.includes('no-depiction')) wrong.push(`${r.id}: "${r.label}", ${r.desc ?? ''}`);
    }
  }
  assert.deepEqual(wrong, [], 'give the record a word more, by a row of `labels` in schema/record-fixes.json');
});
