// The checks `addresses` and `images`: no published address is lost; no picture that may not be shown is on a page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { idsOf, loadFormer, lostIds, lockFaults, ownAddresses } from '../tools/check/addresses.ts';
import { codeOf, readOut } from '../tools/safety/read-out.ts';
import { pictureProblems, type PictureRules } from '../tools/check/built.ts';

test('the ids and the former ids are read from the lines of a shard', () => {
  const text = '{"id":"place/a","kind":"village"}\n{"id":"place/b","aliases":["place/c","place/d"],"kind":"village"}\n';
  assert.deepEqual(idsOf(text), { ids: ['place/a', 'place/b'], aliases: ['place/c', 'place/d'] });
});

test('an address is lost when it has no record, no heir that lives, and no reason', () => {
  const today = new Set(['object/met-1', 'place/a']);
  const list = { former: { 'object/old': 'object/met-1', 'object/older': 'object/met-2' }, gone: { 'place/x': 'It was no place.', 'place/y': ' ' } };
  assert.deepEqual(lostIds(['place/a', 'object/old', 'object/older', 'place/x', 'place/y', 'place/z', 'place/z'], today, list), ['object/older', 'place/y', 'place/z']);
});

test('the list of the entities that were read and left out holds codes only', () => {
  const { sha256 } = JSON.parse(readFileSync(new URL('../schema/read-out.json', import.meta.url), 'utf8')) as { sha256: string[] };
  assert.ok(sha256.length > 0);
  for (const s of sha256) assert.match(s, /^[0-9a-f]{64}$/);
  assert.deepEqual(sha256, [...new Set(sha256)].sort());
  const list = new Set([codeOf('person/example')]);
  assert.equal(readOut('person/example', list), true);
  assert.equal(readOut('person/examples', list), false);
});

test('the list of former addresses is well formed', () => {
  const { former, gone } = loadFormer();
  for (const [from, to] of Object.entries(former)) {
    assert.match(from, /^[a-z]+\/[a-z0-9-]+$/);
    assert.match(to, /^[a-z]+\/[a-z0-9-]+$/);
    assert.ok(!(to in former), `${from} leads to ${to}, which is itself a former address`);
    assert.ok(!(from in gone), `${from} is in both lists`);
  }
  for (const [id, why] of Object.entries(gone)) assert.ok(why.trim().length > 10, id);
});

test('a hidden picture may stand nowhere, and human remains only inside their notice', () => {
  const rules: PictureRules = new Map([['met/1', 'hidden'], ['met/2', 'veiled']]);
  const veil = '<figure class="fig veil"><details><summary><img src="/media/met/2-veil.avif"></summary><img src="/media/met/2-960.avif"></details></figure>';
  assert.deepEqual(pictureProblems(`<img src="/media/met/3-960.avif">${veil}<img class="thumb" src="/media/met/2-veil.avif">`, rules), []);
  assert.equal(pictureProblems('<img src="/media/met/1-400.avif">', rules).length, 1);
  assert.equal(pictureProblems('<img src="/media/met/1-veil.avif">', rules).length, 1);
  assert.equal(pictureProblems('<meta property="og:image" content="https://egypt.islam.museum/media/met/2-960.avif">', rules).length, 1);
  assert.equal(pictureProblems('<meta property="og:image" content="https://egypt.islam.museum/media/share/met/2.jpg">', rules).length, 1);
  assert.equal(pictureProblems('<meta property="og:image" content="https://egypt.islam.museum/media/share/met/1.jpg">', rules).length, 1);
  assert.deepEqual(pictureProblems('<meta property="og:image" content="https://egypt.islam.museum/media/share/met/12.jpg">', rules), []);
  assert.equal(pictureProblems(`${veil}<img srcset="/media/met/2-400.avif 400w, /media/met/2-960.avif 960w">`, rules).length, 1);
  // The base must be the whole name: met/12 is another picture than met/1.
  assert.deepEqual(pictureProblems('<img src="/media/met/12-400.avif">', rules), []);
});

test('the pages that are no record: lists are locked, their later pages are not', () => {
  const pages = ['/', '/year/1/', '/year/2/', '/place/aswan/', '/collection/all/a/', '/collection/all/a/2/', '/collection/all/a/3/', '/collection/all/b/5/', '/place/aswan/i-born-in-person/'];
  const own = ownAddresses(pages, (url) => url === '/place/aswan/');
  // "/year/2/" is a year, because "/year/" is no list; "/collection/all/b/5/" has no page before it.
  assert.deepEqual(own, ['/', '/collection/all/a/', '/collection/all/b/5/', '/place/aswan/i-born-in-person/', '/year/1/', '/year/2/']);
  assert.deepEqual(lockFaults(own, own, new Set(pages), {}), []);
  const left = new Set(pages.filter((p) => p !== '/year/1/'));
  assert.match(lockFaults(own, own.filter((p) => p !== '/year/1/'), left, {}).join('\n'), /^the address \/year\/1\/ is not in the build and leads nowhere/);
  assert.deepEqual(lockFaults(own, own.filter((p) => p !== '/year/1/'), left, { '/year/1/': '/century/1/' }), []);
  assert.match(lockFaults(own.slice(1), own, new Set(pages), {})[0], /^the page \/ is not in the file/);
});
