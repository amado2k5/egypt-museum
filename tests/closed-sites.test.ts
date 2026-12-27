// Sites whose robots.txt says no (schema/closed-sites.json) are no source of the museum.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedCheck, closedProblems, closedSite } from '../tools/check/closed-sites.ts';

const sites = [['example.com', 'Closed to all robots', '2026-12-24']];

test('a host stands for its subdomains and for no other host', () => {
  assert.ok(closedSite('https://example.com/a', sites));
  assert.ok(closedSite('https://www.example.com/a', sites));
  assert.equal(closedSite('https://notexample.com/a', sites), undefined);
  assert.equal(closedSite('https://example.com.eg/a', sites), undefined);
  assert.equal(closedSite('no address', sites), undefined);
});

test('a source on a closed site is a problem, and so is a row without a day', () => {
  assert.match(closedProblems([{ id: 'source/x', url: 'https://www.example.com/a' }], sites).join(), /source\/x is a page of example\.com/);
  assert.deepEqual(closedProblems([{ id: 'source/y', url: 'https://other.org/' }, { id: 'source/book' }], sites), []);
  assert.match(closedProblems([], [['example.com', 'why', '']]).join(), /without a host, a reason or a day/);
});

test('the data file that a museum gives out under an open licence is no page of its site', () => {
  const museum = { id: 'source/museum', url: 'https://www.example.com/data', kind: 'museum-collection' };
  assert.deepEqual(closedProblems([{ ...museum, lic: 'cc-by' }], sites), []);
  assert.equal(closedProblems([{ ...museum, lic: 'link-only' }], sites).length, 1);
  assert.equal(closedProblems([{ ...museum, kind: 'web-page', lic: 'cc-by' }], sites).length, 1);
});

test('a page read by hand passes by its own name, and only that page', () => {
  const page = { id: 'source/a', url: 'https://www.example.com/a', lic: 'link-only' };
  const other = { id: 'source/b', url: 'https://www.example.com/b', lic: 'link-only' };
  const leave = [['source/a', '2026-12-27']];
  assert.deepEqual(closedProblems([page], sites, leave), []);
  assert.match(closedProblems([page, other], sites, leave).join(), /^source\/b is a page of example\.com/);
});

test('a leave without a day, without a closed source or for a copy is a problem', () => {
  const page = { id: 'source/a', url: 'https://www.example.com/a', lic: 'link-only' };
  assert.match(closedProblems([page], sites, [['source/a', '']]).join(), /without a source or a day/);
  assert.match(closedProblems([{ ...page, url: 'https://other.org/' }], sites, [['source/a', '2026-12-27']]).join(), /no source on a closed site/);
  assert.match(closedProblems([], sites, [['source/a', '2026-12-27']]).join(), /no source on a closed site/);
  assert.match(closedProblems([{ ...page, lic: 'cc-by' }], sites, [['source/a', '2026-12-27']]).join(), /never copied/);
});

test('the sources of today are open', async () => {
  assert.deepEqual(await closedCheck.run(), []);
});
