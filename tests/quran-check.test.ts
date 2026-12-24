// The check `quran` (tools/check/quran.ts) and its filter of word groups (tools/ingest/lib/grams.ts).
// No verse is typed in this file: the positive test reads one from islam.museum's repository where it is on
// the machine, and the tests of the method use made-up words.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { quranIn, quranProblems } from '../tools/check/quran.ts';
import { Filter, arabicWords, englishWords, groups, runsIn } from '../tools/ingest/lib/grams.ts';

test('the filter knows the groups that were put in, and a run needs groups in a row', () => {
  const source = 'one two three four five six seven eight nine ten eleven twelve'.split(' ');
  const all = groups(source, 6);
  const f = new Filter(all.length);
  for (const g of all) f.add(g);
  assert.deepEqual(runsIn('say one two three four five six seven now'.split(' '), 6, f), ['one two three four five six seven']);
  assert.deepEqual(runsIn('say one two three four five six now'.split(' '), 6, f), [], 'one group alone is not reported');
  assert.deepEqual(runsIn('two one three five four six seven eight'.split(' '), 6, f), [], 'the same words in another order');
});

test('the words are compared without vowel marks, signs or capitals', () => {
  assert.deepEqual(arabicWords('مِصْرَ، أُمُّ الدُّنْيَا'), ['مصر', 'ام', 'الدنيا']);
  assert.deepEqual(englishWords("The King's house, in Egypt!"), ['the', 'kings', 'house', 'in', 'egypt']);
});

test('ordinary sentences of the museum are not reported, and a verse sign is', () => {
  for (const t of [
    'Sura 12 tells that the brothers of Joseph took him away and agreed to put him into a well.',
    'The king of Egypt was the son of the sun god, and the people of the land paid a tax in grain.',
    'مسجد عمرو بن العاص في الفسطاط', 'محافظة كفر الشيخ', 'a79d3a278631092a60adb33aedfc8bb90b610f60e25aa40c1ba8b66e82fa9b88',
  ]) assert.deepEqual(quranIn(t), [], t);
  assert.equal(quranIn('a line \uFD3F … \uFD3E').length, 1);
});

test('a citation marker and the address of a link are not text; a record of islam.museum is not this museum\'s text', () => {
  assert.deepEqual(quranProblems('content/en/story/a.md', 'He told them {cite:quran 12:20} and [more](/story/let-the-children-of-israel-go-with-me/).\n'), []);
  assert.deepEqual(quranProblems('data/source/im-00.jsonl', JSON.stringify({ id: 'source/a', own: 'im', label: '\uFD3F' }) + '\n'), []);
  assert.equal(quranProblems('data/source/x-00.jsonl', JSON.stringify({ id: 'source/a', label: '\uFD3F' }) + '\n').length, 1);
});

const IM = process.env.IM_REPO ?? '/Users/ahmedabdelaal/islam-museum';
test('a verse of the frozen source is found, in Arabic and in its English translation', { skip: !existsSync(IM) && 'islam.museum is not on this machine' }, () => {
  const text = execFileSync('git', ['-C', IM, 'show', 'origin/main:data/passage/quran-12-21.yaml'], { encoding: 'utf8' });
  const arabic = JSON.parse(`"${/^text_search: "((?:[^"\\]|\\.)*)"/m.exec(text)![1]}"`) as string;
  const english = JSON.parse(`"${/^ {2}en: \{ text: "((?:[^"\\]|\\.)*)"/m.exec(text)![1]}"`) as string;
  assert.ok(quranIn(arabic).length >= 1, 'the Arabic text');
  assert.ok(quranIn(arabic, true).length >= 1, 'the Arabic text in a record');
  assert.ok(quranIn(`As the sura says: ${english.split(' ').slice(0, 12).join(' ')} and so on.`).length >= 1, 'twelve words of the translation inside a sentence');
  assert.deepEqual(quranIn(arabic.split(' ').slice(0, 3).join(' ')), [], 'three words are too few to tell');
});
