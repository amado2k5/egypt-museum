import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bidiProblem, controlProblem, isOwn, isText } from '../tools/check/lib.ts';

test('balanced bidirectional controls pass', () => {
  assert.equal(bidiProblem('Aswan (\u2067أسوان\u2069) is a city.'), null);
  assert.equal(bidiProblem('plain text'), null);
});

test('an isolate that is not closed is reported', () => {
  assert.match(bidiProblem('Aswan (\u2067أسوان) is a city.')!, /isolate is not closed/);
});

test('a close with no open is reported', () => {
  assert.match(bidiProblem('text\u2069')!, /closed but was not opened/);
  assert.match(bidiProblem('text\u202c')!, /closed but was not opened/);
});

test('an override that is not closed is reported', () => {
  assert.match(bidiProblem('\u202etext')!, /not closed/);
});

test('control characters and the replacement character are reported', () => {
  assert.equal(controlProblem('tab\tis fine'), null);
  assert.match(controlProblem('bad\u0007bell')!, /U\+0007/);
  assert.match(controlProblem('broken \ufffd text')!, /U\+FFFD/);
  assert.match(controlProblem('\ufeffstart')!, /U\+FEFF/);
});

test('text files and own folders are recognised', () => {
  assert.equal(isText('data/place/places-01.jsonl'), true);
  assert.equal(isText('site/static/mark.png'), false);
  assert.equal(isOwn('docs/engineering/04-architecture.md'), true);
  assert.equal(isOwn('sources-raw/round-1.jsonl'), false);
});
