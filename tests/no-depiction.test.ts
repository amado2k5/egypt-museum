// The people who are never shown: the marks that give the flag `no-depiction`, the schema file and the checks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { imMarks, labelProblems, listedMark, loadMarks, neverShown, wdMarks, type Marks } from '../tools/ingest/lib/no-depiction.ts';
import { flagProblems, listedProblems, unflaggedProphet } from '../tools/check/records.ts';
import { licenceProblems } from '../tools/check/media.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../tools/ingest/lib/paths.ts';

const MARKS = loadMarks();

test('islam.museum marks a Companion by a role, a story role or the roll of the Companions', () => {
  assert.deepEqual(imMarks({ roles: ['companion', 'general'] }, MARKS), ['role companion']);
  assert.deepEqual(imMarks({ roles: ['warrior'], story_roles: [{ role: 'companion', sources: ['source/x'] }] }, MARKS), ['story role companion']);
  assert.deepEqual(imMarks({ relations: [{ type: 'member_of', target: 'group/sahaba' }, { type: 'member_of', target: 'group/ansar' }] }, MARKS),
    ['member of group/sahaba', 'member of group/ansar']);
  // A convert at the hands of the Prophet met him.
  assert.deepEqual(imMarks({ roles: ['caliph'], relations: [{ type: 'converted_under', target: 'person/muhammad' }] }, MARKS), ['converted_under person/muhammad']);
});

test('islam.museum marks a prophet by a role or a story role, and the household of the Prophet by a story role, a tag or a relation', () => {
  assert.deepEqual(imMarks({ themes: ['prophets'], story_roles: [{ role: 'prophet-figure', status: 'scriptural' }] }, MARKS),
    ['story role prophet-figure', 'theme prophets, and no role of a later person']);
  assert.deepEqual(imMarks({ roles: ['prophet'] }, MARKS), ['role prophet']);
  assert.deepEqual(imMarks({ roles: ['wet-nurse'], story_roles: [{ role: 'family-of-the-prophet' }] }, MARKS), ['story role family-of-the-prophet']);
  assert.deepEqual(imMarks({ tags: ['bayt-browser', 'bayt-ahl'] }, MARKS), ['tag bayt-ahl']);
  assert.deepEqual(imMarks({ relations: [{ type: 'spouse_of', target: 'person/muhammad' }] }, MARKS), ['spouse_of person/muhammad']);
  assert.deepEqual(imMarks({ roles: ['prophetic-family'], relations: [{ type: 'child_of', target: 'person/muhammad' }] }, MARKS),
    ['role prophetic-family', 'child_of person/muhammad']);
});

test('the theme "prophets" flags a figure of the stories, not a scholar who wrote about the prophets', () => {
  // Maryam, the wife of Pharaoh, Haman: the theme and no role.
  assert.deepEqual(imMarks({ themes: ['prophets'] }, MARKS), ['theme prophets, and no role of a later person']);
  assert.deepEqual(imMarks({ themes: ['prophets'], roles: ['prophet-household'] }, MARKS),
    ['role prophet-household', 'theme prophets, and no role of a later person']);
  // A historian of the fourteenth century who wrote a life of the Prophet.
  assert.deepEqual(imMarks({ themes: ['prophets'], roles: ['scholar', 'historian', 'poet'] }, MARKS), []);
});

test('a person with none of the marks is not flagged', () => {
  assert.deepEqual(imMarks({ roles: ['scholar', 'jurist'], themes: ['law-and-courts'], tags: ['ulama-browser'],
    relations: [{ type: 'member_of', target: 'group/banu-umayya' }, { type: 'corresponded_with', target: 'person/muhammad' }],
    story_roles: [{ role: 'ruler' }] }, MARKS), []);
  assert.deepEqual(imMarks({}, MARKS), []);
  // Fields of another shape do no harm.
  assert.deepEqual(imMarks({ roles: 'companion', story_roles: ['companion', null], relations: [null, 'x'], tags: [1] }, MARKS), []);
});

test('a statement of Wikidata gives the flag, with or without qualifiers', () => {
  assert.deepEqual(wdMarks({ c: { P106: ['Q82955', 'Q168827'] } }, MARKS), ['Wikidata P106 Q168827 (prophet of Islam)']);
  assert.deepEqual(wdMarks({ c: { P361: [{ v: 'Q188711', q: { P580: { t: '+0620-00-00', p: 9 } } }] } }, MARKS), ['Wikidata P361 Q188711 (companions of the Prophet)']);
  // A normal statement beside a preferred one counts too: a doubt is decided for the flag.
  assert.deepEqual(wdMarks({ c: { P106: ['Q1234', { v: 'Q188711', n: 1 }] } }, MARKS), ['Wikidata P106 Q188711 (companions of the Prophet)']);
  assert.deepEqual(wdMarks({ c: { P31: ['Q20643955'] } }, MARKS), ['Wikidata P31 Q20643955 (human biblical figure)']);
  // The same value under another property says something else.
  assert.deepEqual(wdMarks({ c: { P138: ['Q188711'], P106: ['Q82955'] } }, MARKS), []);
  assert.deepEqual(wdMarks({ c: {} }, MARKS), []);
});

test('a statement that the museum leaves out of its lists still forbids a picture', () => {
  const rows = [['Q900', 'A prophet', 'P106', 'Q168827', 'no occupation in a list'], ['Q901', 'A writer', 'P106', 'Q36180', 'another reason']];
  assert.deepEqual(wdMarks({ q: 'Q900', c: { P106: [] } }, MARKS, rows), ['Wikidata P106 Q168827 (prophet of Islam)']);
  assert.deepEqual(wdMarks({ q: 'Q901', c: {} }, MARKS, rows), []);
  // The two rows of the real table for which this was written.
  assert.ok(wdMarks({ q: 'Q563644', c: {} }, MARKS).length && wdMarks({ q: 'Q2513598', c: {} }, MARKS).length);
});

test('the hand list finds a record by its id or by its Wikidata id', () => {
  const marks: Marks = { ...MARKS, records: [{ id: 'person/a', wikidata: 'Q1', label: 'A', why: 'the same person as b' }] };
  assert.deepEqual(listedMark('person/a', undefined, marks), ['named by hand: the same person as b']);
  assert.deepEqual(listedMark('person/other-slug', 'Q1', marks), ['named by hand: the same person as b']);
  assert.deepEqual(listedMark('person/c', 'Q2', marks), []);
  assert.deepEqual(listedMark('person/c', undefined, marks), []);
});

test('a statement whose label is another one in the harvest is reported', () => {
  const labels: Record<string, string> = { Q42857: 'prophet', Q168827: 'prophet of Islam', Q188711: 'companions of the Prophet',
    Q20643955: 'human biblical figure', Q12405827: 'biblical character' };
  assert.deepEqual(labelProblems(MARKS, (q) => labels[q]), []);
  const got = labelProblems(MARKS, (q) => (q === 'Q42857' ? 'a galaxy' : labels[q]));
  assert.equal(got.length, 1);
  assert.match(got[0], /Q42857 is "a galaxy" in the harvest; schema\/no-depiction\.json says "prophet"/);
  assert.match(labelProblems(MARKS, () => undefined)[0], /\(no label\)/);
});

test('the schema file: every hand entry names a person or a subject, a label and a reason; every statement has a label', () => {
  for (const r of MARKS.records) {
    assert.match(r.id, /^(?:person|topic|event|object)\/[a-z0-9-]+$/);
    assert.ok(r.label.trim() && r.why.trim(), r.id);
    if (r.wikidata !== undefined) assert.match(r.wikidata, /^Q\d+$/);
  }
  assert.equal(new Set(MARKS.records.map((r) => r.id)).size, MARKS.records.length);
  for (const s of MARKS.wikidata) { assert.match(s.p, /^P\d+$/); assert.match(s.v, /^Q\d+$/); assert.ok(s.label.trim()); }
  // The flag is in the list of flags, for persons, and for the subjects, the events and the objects whose pictures show one.
  const flags = JSON.parse(readFileSync(join(ROOT, 'schema', 'flags.json'), 'utf8')).flags as Record<string, { classes: string[] }>;
  assert.deepEqual(flags['no-depiction'].classes, ['person', 'topic', 'event', 'object']);
});

test('neverShown reads the flag', () => {
  assert.equal(neverShown({ flags: ['contested', 'no-depiction'] }), true);
  assert.equal(neverShown({ flags: ['contested'] }), false);
  assert.equal(neverShown({}), false);
});

test('the check schema: a flag comes from the list and stands on a class that may carry it', () => {
  const flags = { 'no-depiction': { classes: ['person'] }, 'human-remains': { classes: ['media', 'object'] } };
  assert.deepEqual(flagProblems({ id: 'person/a', flags: ['no-depiction'] }, 'person', flags), []);
  assert.deepEqual(flagProblems({ id: 'person/a' }, 'person', flags), []);
  assert.deepEqual(flagProblems({ id: 'place/a', flags: ['no-depiction'] }, 'place', flags), ['place/a: the flag "no-depiction" is not a flag of the class place']);
  assert.deepEqual(flagProblems({ id: 'person/a', flags: ['no-depicton'] }, 'person', flags), ['person/a: the flag "no-depicton" is not in schema/flags.json']);
});

test('the check schema: a hand-listed person exists, has the listed label and Wikidata id, and carries the flag', () => {
  const listed = [{ id: 'person/a', wikidata: 'Q1', label: 'A' }, { id: 'person/b', label: 'B' }];
  type Person = { label: string; ext?: Record<string, string>; flags?: string[] };
  const good = new Map<string, Person>([['person/a', { label: 'A', ext: { wikidata: 'Q1' }, flags: ['no-depiction'] }], ['person/b', { label: 'B', flags: ['contested', 'no-depiction'] }]]);
  assert.deepEqual(listedProblems(listed, good), []);
  assert.deepEqual(listedProblems(listed, new Map([['person/a', good.get('person/a')!]])), ['person/b is in the hand list and no record has this id']);
  const wrong = new Map<string, Person>([['person/a', { label: 'Another A', ext: { wikidata: 'Q2' } }], ['person/b', good.get('person/b')!]]);
  const got = listedProblems(listed, wrong);
  assert.equal(got.length, 3);
  assert.match(got[0], /the hand list says "A", the record is "Another A"/);
  assert.match(got[1], /the hand list says Q1, the record has Q2/);
  assert.match(got[2], /does not carry the flag no-depiction/);
});

test('the check licences reports a person who is never shown and has a picture', () => {
  const media = [{ file: 'data/media/test-00.jsonl', line: 1, rec: {
    id: 'media/commons-1', kind: 'image', label: 'A picture', lic: 'cc0', credit: 'A', page: 'https://example.org/1',
    file: { base: 'commons/1', w: [400], fmt: 'avif' }, src: [{ id: 'source/test' }], prov: { by: 'test', v: 1 },
  } }];
  const index = { packs: [{ name: 'pack-0001.tar', sha256: 'b'.repeat(64), bytes: 4096, files: 1 }, { name: 'share-0001.tar', sha256: 'b'.repeat(64), bytes: 4096, files: 1 }],
    lines: [{ k: 'commons/1-400.avif', h: 'a'.repeat(64), n: 10, p: 'pack-0001.tar' }, { k: 'share/commons/1.jpg', h: 'a'.repeat(64), n: 10, p: 'share-0001.tar' }] };
  const person = (flags: string[], img: string[]) => [{ file: 'data/person/test-00.jsonl', line: 3, id: 'person/a', img, flags }];
  const messages = (flags: string[], img: string[]) => licenceProblems(media, person(flags, img), index, { cc0: { copy: true } }).map((p) => p.message);
  assert.deepEqual(messages(['no-depiction'], ['media/commons-1']), ['person/a: is flagged no-depiction (a person who is never shown) and has a picture in img']);
  assert.deepEqual(messages(['no-depiction'], []), []);
  assert.deepEqual(messages(['contested'], ['media/commons-1']), []);
});

test('a person who is described as a prophet or a Companion and lost the flag is found; a priest of Amun is not', () => {
  const p = (label: string, desc: string, flags?: string[]) => unflaggedProphet({ id: 'person/x', label, desc, flags });
  assert.match(p('Joseph in Islam', 'Prophet and son of Jacob in Islam')!, /does not carry the flag/);
  assert.match(p('A name', 'Companion of the Prophet')!, /does not carry the flag/);
  assert.match(p('A name', 'Biblical figure')!, /does not carry the flag/);
  assert.equal(p('Joseph in Islam', 'Prophet and son of Jacob in Islam', ['no-depiction']), undefined);
  assert.equal(p('Anen', 'Ancient Egyptian priest, Second Prophet of Amun'), undefined);
  assert.equal(p('Mentuemhat', 'Ancient Egyptian prophet'), undefined);
  assert.equal(p('Zeno the Prophet', 'Egyptian monk and a Desert Father'), undefined);
  assert.equal(p('Alaa Hamed', "Preacher known for courses on the Prophet's biography"), undefined);
});
