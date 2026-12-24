// The format of a story file (content/en/story/<slug>.md) and the record that the museum makes from it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { parseStory, recordsOf, storyRecord } from '../site/lib/story.ts';

const FILE = resolve(import.meta.dirname, 'fixtures/story/trial-walk.md');
const text = readFileSync(FILE, 'utf8');
const FRONT = '---\ntitle: A title\nkind: exhibit\nline: One line.\nby: a model\nwritten: 2026-12-24\n---\n\n';

test('a story file is read into its opening, its parts and their directives', () => {
  const s = parseStory(text, 'trial-walk.md', 'trial-walk');
  assert.equal(s.title, 'Trial walk along the river');
  assert.equal(s.kind, 'walk');
  assert.match(s.intro, /^This is trial text/);
  assert.deepEqual(s.parts.map((p) => p.title), ['Abu Simbel', 'Kom Ombo', 'Two accounts', 'Giza']);
  assert.deepEqual(s.parts.map((p) => p.n), [1, 2, 3, 4]);
  assert.equal(s.parts[0].place, 'monument/abu-simbel');
  assert.equal(s.parts[0].picture, 'media/commons-21975192');
  assert.deepEqual(s.parts[0].see, ['place/abu-simbel', 'place/aswan']);
  // No directive is left in the prose.
  for (const p of s.parts) assert.doesNotMatch(p.text + p.after, /^::/m);
});

test('labelled accounts are kept apart from the text before and after them', () => {
  const p = parseStory(text, 'trial-walk.md', 'trial-walk').parts[2];
  assert.deepEqual(p.views.map((v) => v.label), ['The first account', 'The second account']);
  assert.match(p.views[0].text, /^Trial text of the first account/);
  assert.equal(p.text, 'A trial part with two labelled accounts.');
  assert.equal(p.after, 'Text after the accounts.');
});

test('a mistake in a story file stops the build and names the line', () => {
  const bad = (body: string, want: RegExp) => assert.throws(() => parseStory(FRONT + body, 'x.md', 'x'), want);
  bad('## Part\n\nText.\n', /opens with a paragraph/);
  bad('Opening.\n', /at least one part/);
  bad('Opening.\n\n## Part\n', /has no text/);
  bad('Opening.\n\n# Title\n\n## Part\n\nText.\n', /no first-level heading/);
  bad(':: place place/giza\n\nOpening.\n\n## Part\n\nText.\n', /x\.md:9: .*before the first heading/);
  bad('Opening.\n\n## Part\n:: place giza\n\nText.\n', /x\.md:12: "giza" is not the id of a record/);
  bad('Opening.\n\n## Part\n:: place person/khufu\n\nText.\n', /a place or a monument/);
  bad('Opening.\n\n## Part\n:: picture place/giza\n\nText.\n', /a media record/);
  bad('Opening.\n\n## Part\n:: place place/giza\n:: place place/cairo\n\nText.\n', /already has a place/);
  bad('Opening.\n\n## Part\n:: sound media/x\n\nText.\n', /unknown directive "sound"/);
  bad('Opening.\n\n## Part\n\nText.\n\n:: end\n', /no view is open/);
  bad('Opening.\n\n## Part\n\nText.\n\n:: view Only one\n\nIts text.\n\n:: end\n', /has one view/);
  bad('Opening.\n\n## Part\n\n:: view One\n\n:: view Two\n\nText.\n\n:: end\n', /the view "One" .* has no text/);
  bad('Opening.\n\n## Part\n\n:: view\n\nText.\n', /a view needs its label/);
  // A directive never touches a line of prose: the citation checker reads the file by its paragraphs.
  bad('Opening.\n\n## Part\n:: place place/giza\nText.\n', /leave an empty line/);
  bad('Opening.\n\n## Part\n\nText.\n:: see place/giza\n', /leave an empty line/);
  // The front part of a story has three lines more than the front part of an account.
  assert.throws(() => parseStory('---\nby: a model\nwritten: 2026-12-24\n---\n\nOpening.\n\n## Part\n\nText.\n', 'x.md', 'x'), /needs "title:"/);
});

test('the record of a story names what the story features, and refuses a record that does not exist', () => {
  const s = parseStory(text, 'trial-walk.md', 'trial-walk');
  const { records, pictures } = recordsOf(s);
  // Places, "see" lists and the links of the prose; each id once.
  assert.deepEqual([...records].sort(), ['monument/abu-simbel', 'place/abu-simbel', 'place/aswan', 'place/edfu', 'place/giza', 'place/kom-ombo', 'place/memphis']);
  assert.deepEqual(pictures, ['media/commons-21975192', 'media/commons-151901926', 'media/commons-38128163']);
  const known = new Set([...records, ...pictures]);
  const r = storyRecord(s, (id) => known.has(id));
  assert.equal(r.id, 'story/trial-walk');
  assert.equal(r.kind, 'walk');
  assert.equal(r.label, 'Trial walk along the river');
  assert.deepEqual(r.img, ['media/commons-21975192']);
  assert.equal(r.rel?.length, 7);
  assert.ok(r.rel?.every((e) => e[0] === 'features'));
  known.delete('place/edfu');
  assert.throws(() => storyRecord(s, (id) => known.has(id)), /place\/edfu/);
});
