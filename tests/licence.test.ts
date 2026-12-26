import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COPY, normaliseLicence } from '../tools/ingest/lib/licence.ts';

const cases: [string, string, boolean][] = [
  ['CC0 1.0 (The Met Open Access, isPublicDomain=true)', 'cc0', true],
  ['Public domain', 'pd', true],
  ['Public Domain Mark', 'pd', true],
  ['Public domain (published before 1931; US)', 'pd', true],
  ['CC BY-SA 4.0', 'cc-by-sa', true],
  ['CC BY-SA 3.0 igo', 'cc-by-sa', true],
  ['Attribution 4.0 International (CC BY 4.0)', 'cc-by', true],
  ['cc-by-4.0 (Zenodo record 15806808, DOI 10.5281/zenodo.15806808)', 'cc-by', true],
  ['CC-BY', 'cc-by', true],
  ['No restrictions', 'no-known-restrictions', true],
  ['gov-work', 'pd', true],
  ['OGL', 'ogl', true],
  ['ODbL 1.0 (OpenStreetMap contributors)', 'odbl', false],
  ['Official document, excluded from protection by Egyptian Law 82/2002 Art. 141', 'official', true],
  ['Public domain in Egypt (author or legal-person term of 50 years expired, Law 82/2002 Arts. 160-162); US status not checked', 'egypt-pd', false],
  ['Edition may be in copyright: read and cite only, never republish', 'read-only', false],
  ['Historic Hansard (UK Parliament); read and cite', 'read-only', false],
  ['CC BY-NC-SA 4.0', 'nc', false],
  ['CC BY-NC-ND', 'nc', false],
  ['', 'unknown', false],
  ['some unknown terms', 'unknown', false],
  // One word that restricts wins over every open word beside it.
  ['Not public domain', 'read-only', false],
  ['This work is no longer in the public domain', 'read-only', false],
  ['CC BY 4.0, personal use only', 'nc', false],
  ['CC BY 4.0. All rights reserved', 'read-only', false],
  ['Copyright status unknown, attribution 2.0', 'unknown', false],
  ['Probably public domain', 'unknown', false],
  ['Public domain?', 'unknown', false],
  ['Public domain in Italy', 'read-only', false],
  ['Public domain in the United States', 'pd', true],
  ['Domaine public', 'pd', true],
  ['https://creativecommons.org/licenses/by-nc/4.0/', 'nc', false],
  ['https://creativecommons.org/licenses/by-sa/3.0/deed.en', 'cc-by-sa', true],
  ['No known copyright restrictions', 'no-known-restrictions', true],
];

test('licence strings map to classes', () => {
  for (const [raw, cls, copy] of cases) {
    const got = normaliseLicence(raw);
    assert.equal(got.cls, cls, raw);
    assert.equal(got.copy, copy, raw);
  }
});

test('the version is kept when the string has one', () => {
  assert.equal(normaliseLicence('CC BY-SA 3.0').version, '3.0');
  assert.equal(normaliseLicence('CC BY 2.5').version, '2.5');
});

test('"Not in copyright" is the public domain, and "In copyright" is not', () => {
  assert.equal(normaliseLicence('Not in copyright').cls, 'pd');
  assert.equal(normaliseLicence('NOT_IN_COPYRIGHT'.replaceAll('_', ' ')).cls, 'pd');
  assert.equal(normaliseLicence('In copyright').cls, 'read-only');
  assert.equal(normaliseLicence('May be in copyright').cls, 'read-only');
});

test('the classes that a tool copies are those of schema/licences.json', () => {
  const { classes } = JSON.parse(readFileSync(new URL('../schema/licences.json', import.meta.url), 'utf8')) as { classes: Record<string, { copy: boolean }> };
  assert.deepEqual([...COPY].sort(), Object.keys(classes).filter((c) => classes[c]!.copy).sort());
});
