// Why a record is in a museum of Egypt (tools/ingest/lib/belong.ts), the list of the states, and the records that the
// texts name.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadFormer } from '../tools/check/addresses.ts';
import { belongFile, belonging, type BelongFile } from '../tools/ingest/lib/belong.ts';
import { allRecords } from '../tools/ingest/lib/jsonl.ts';
import { stateFile, stateReader } from '../tools/ingest/lib/states.ts';
import { accountOf, idsInText, idsInTexts } from '../tools/ingest/lib/textids.ts';
import type { WdEntity } from '../tools/ingest/lib/wd.ts';
import { typesFile } from '../tools/ingest/lib/leftout.ts';

const entity = (q: string, en: string, c: Record<string, unknown[]>, den?: string): WdEntity => ({ q, en, den, sl: {}, nsl: 1, c });
const human = { P31: ['Q5'] };
const labels = new Map(Object.entries({
  Q79: { en: 'Egypt' }, Q170468: { en: 'United Arab Republic' }, Q858: { en: 'Syria' }, Q183: { en: 'Germany' }, Q124943: { en: 'Kingdom of Egypt' }, Q541455: { en: 'Anglo-Egyptian Sudan' },
  Q4918: { en: 'Mediterranean Sea' }, Q87: { en: 'Alexandria' }, Q732358: { en: 'nomarch', den: 'ancient Egyptian local governor' },
  Q100: { en: 'a lake' }, Q28541943: { en: 'Abbasid caliph' },
}));
const read = (list: WdEntity[], change: Partial<BelongFile> = {}) =>
  belonging({ ...belongFile(), keep: [], out: [], lower: [], first: [], ...change }, list, (q) => labels.get(q), new Set(['Q100']), new Set());

test('a word of the name or the description, and a place of Egypt, are reasons; a wide sea is none', () => {
  const battle = entity('Q1', 'Battle of the Nile', { P276: ['Q4918'] });
  const convoy = entity('Q2', 'Battle of the convoy', { P276: ['Q4918'] }, 'naval battle of 1941');
  const lake = entity('Q3', 'Flood', { P276: ['Q100'] });
  const b = read([battle, convoy, lake]);
  assert.match(b.why(battle, 'event')!, /Nile/);
  assert.equal(b.why(convoy, 'event'), undefined);
  assert.match(b.why(lake, 'event')!, /a lake/);
});

test('the description of a value counts: a nomarch is a governor in ancient Egypt', () => {
  const sabou = entity('Q4', 'Sabou', { ...human, P39: ['Q732358'] }, 'monarch');
  assert.match(read([sabou]).why(sabou, 'person')!, /nomarch/);
});

test('a word that is also a name says nothing in the name of a person', () => {
  const nasser = entity('Q5', 'Nasser Khan', human);
  assert.equal(read([nasser]).why(nasser, 'person'), undefined);
});

test('the citizenship of the United Arab Republic is no tie for a person of Syria', () => {
  const syrian = entity('Q6', 'A', { ...human, P27: ['Q170468', 'Q858'] });
  const described = entity('Q7', 'B', { ...human, P27: ['Q170468'] }, 'Syrian poet');
  const swiss = entity('Q8', 'C', { ...human, P27: ['Q170468', 'Q183'] });
  const b = read([syrian, described, swiss]);
  assert.equal(b.why(syrian, 'person'), undefined);
  assert.equal(b.why(described, 'person'), undefined);
  assert.match(b.why(swiss, 'person')!, /United Arab Republic/);
});

test('a citizenship of the Kingdom of Egypt is no tie for a person of the Sudan, and Cairo is one', () => {
  const poet = entity('Q11', 'A', { ...human, P27: ['Q541455', 'Q124943'], P19: ['Q541455'] }, 'Sudanese poet');
  const egyptian = entity('Q12', 'B', { ...human, P27: ['Q124943', 'Q79'] }, 'Sudanese film director');
  const farouk = entity('Q13', 'C', { ...human, P27: ['Q124943'] });
  const b = read([poet, egyptian, farouk]);
  assert.equal(b.why(poet, 'person'), undefined);
  assert.match(b.why(egyptian, 'person')!, /Egypt/);
  assert.match(b.why(farouk, 'person')!, /Kingdom of Egypt/);
});

test('Egypt as one of many countries is no tie for a language or a people', () => {
  const many = ['Q79', 'Q1001', 'Q1002', 'Q1003', 'Q1004', 'Q1005'];
  const wide = entity('Q9', 'Malay', { P17: many });
  const own = entity('Q10', 'Domari', { P17: ['Q79', 'Q858'] });
  const b = read([wide, own]);
  assert.equal(b.why(wide, 'topic'), undefined);
  assert.match(b.why(own, 'topic')!, /Egypt/);
});

test('one step from a record with a tie is a tie, and two steps are none', () => {
  const son = entity('Q11', 'Son', { ...human, P19: ['Q87'], P22: ['Q12'] });
  const father = entity('Q12', 'Father', { ...human, P22: ['Q13'] });
  const grandfather = entity('Q13', 'Grandfather', human);
  const b = read([son, father, grandfather]);
  assert.match(b.why(father, 'person')!, /Son/);
  assert.equal(b.why(grandfather, 'person'), undefined);
});

test('a caliph counts only for the years in which Egypt was under the caliphs', () => {
  const at = (from: number, to: number) => [{ v: 'Q28541943', q: { P580: { t: `+${String(from).padStart(4, '0')}-00-00`, p: 9 }, P582: { t: `+${String(to).padStart(4, '0')}-00-00`, p: 9 } } }];
  const early = entity('Q14', 'Early', { ...human, P39: at(813, 833) });
  const fatimidTime = entity('Q15', 'Later', { ...human, P39: at(1031, 1075) });
  const b = read([early, fatimidTime]);
  assert.match(b.why(early, 'person')!, /Abbasid caliph/);
  assert.equal(b.why(fatimidTime, 'person'), undefined);
});

test('a row must name the label of the stored file, must be needed, and must find its entity', () => {
  const x = entity('Q16', 'Black Death', {});
  assert.equal(read([x], { keep: [['Q16', 'Black Death', 'It reached Egypt in 1348']] }).why(x, 'event'), 'It reached Egypt in 1348');
  assert.throws(() => read([x], { keep: [['Q16', 'White Death', 'why']] }).why(x, 'event'), /expects the label/);
  const nile = entity('Q17', 'Battle of the Nile', {});
  assert.throws(() => read([nile], { keep: [['Q17', 'Battle of the Nile', 'why']] }).why(nile, 'event'), /has a reason by the rule now/);
  assert.deepEqual(read([x], { out: [['Q18', 'Nothing', 'why']] }).unused(), ['Q18']);
});

test('of the first importance is what is itself about Egypt', () => {
  const war = entity('Q19', 'World War I', { P710: ['Q79'] });
  const song = entity('Q20', 'Song', { P17: ['Q79'] });
  const b = read([war, song], { lower: [['Q20', 'Song', 'why']] });
  assert.equal(b.central(war, 'event'), false);
  assert.equal(b.central(song, 'work'), false);
  assert.equal(read([song]).central(song, 'work'), true);
  assert.equal(read([war], { first: [['Q19', 'World War I', 'why']] }).central(war, 'event'), true);
});

test('every row of the table gives a reason, and no entity stands in two parts that contradict', () => {
  const f = belongFile();
  for (const r of [...f.keep, ...f.out, ...f.lower, ...f.first]) assert.ok(r.length === 3 && /^Q\d+$/.test(r[0]!) && r[2]!.length > 15, r.join(' | '));
  const all = [...f.keep, ...f.out].map((r) => r[0]);
  assert.equal(new Set(all).size, all.length);
  assert.ok(f.lower.every((r) => !f.first.some((x) => x[0] === r[0])));
});

test('the ids that a text names are read, and an account is about its own record', () => {
  assert.deepEqual([...idsInText('See [a](/person/al-rashid/) and `event/suez-crisis`, not my-person/x or /time/rulers/.')], ['person/al-rashid', 'event/suez-crisis']);
  assert.equal(accountOf('content/en/event/neolithic-revolution.md'), 'event/neolithic-revolution');
  assert.equal(accountOf('content/en/pages/about.md'), undefined);
});

test('no record that an account, a page or a guide of the search names is gone, and none that is gone is here', () => {
  const { gone } = loadFormer();
  const ids = new Set([...allRecords()].map((r) => r.id));
  const texts = idsInTexts();
  assert.deepEqual(Object.keys(gone).filter((id) => texts.has(id)), []);
  assert.deepEqual(Object.keys(gone).filter((id) => ids.has(id)), []);
});

test('a state that the list does not know is named, and a listed or a joined one is not', () => {
  const f = stateFile();
  const r = stateReader(f, new Set(['Q21']));
  assert.equal(r.has(entity('Q12560', 'Ottoman Empire', {})), true);
  assert.equal(r.has(entity('Q21', 'joined', {})), true);
  assert.equal(r.has(entity(f.out[0]![0]!, f.out[0]![1]!, {})), false);
  assert.deepEqual(r.unknown(), []);
  r.has(entity('Q22', 'A new empire', {}, 'somewhere'));
  assert.deepEqual(r.unknown(), ['Q22 "A new empire": somewhere']);
});

test('the line of the states has a record for each and leaves no gap from the first kings to today', () => {
  const f = stateFile();
  const states = new Map([...allRecords()].filter((r) => r.id.startsWith('state/')).map((r) => [r.id, r]));
  const listed = [...f.line, ...f.dynasties, ...f.eras, ...f.others];
  for (const [id, q, label] of listed) {
    const r = states.get(id!);
    assert.ok(r, `${id} has no record`);
    assert.equal(r.ext?.wikidata ?? '', q, id);
    assert.equal(r.label, label, id);
  }
  // Every state of the museum is on the list, and the joined ones are not records.
  const known = new Set(listed.map((r) => r[0]));
  assert.deepEqual([...states.keys()].filter((id) => !known.has(id)), []);
  for (const row of typesFile().same ?? []) if (row[2]!.startsWith('state/')) assert.ok(states.has(row[2]!), row[2]);
  // The books and Wikidata differ by up to forty years on the ends of the oldest times.
  const spans = f.line.map(([id]) => states.get(id!)!).map((r) => [r.start?.y ?? (r.id === 'state/ikhshidid-dynasty' ? 935 : NaN), r.end?.y ?? new Date().getFullYear()] as const)
    .sort((a, b) => a[0] - b[0]);
  let covered = spans[0]![0];
  assert.ok(covered <= -3000);
  for (const [from, to] of spans) {
    assert.ok(from - covered <= (from < -500 ? 40 : 0), `nothing between ${covered} and ${from}`);
    covered = Math.max(covered, to);
  }
  assert.ok(covered >= new Date().getFullYear());
  for (const r of f.others) assert.ok(r[3]!.length > 10, r[0]);
});
