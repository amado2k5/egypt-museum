// The manifest tool: the inventory of a build.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { MANIFEST_PATH, byCodeUnit, listFiles, makeManifest, manifestText, parseManifest, writeManifest } from '../../tools/deploy/manifest.mjs';
import { sha256, writeTree } from './helpers.js';

async function tree(files) {
  const dir = await mkdtemp(join(tmpdir(), 'egypt-manifest-'));
  await writeTree(dir, files);
  return dir;
}

test('the manifest lists every file but _meta/, with the SHA-256 and the size, keys sorted', async (t) => {
  const dir = await tree({ 'index.html': 'home', 'place/aswan/index.html': 'aswan', 'assets/site.css': 'css', 'Zeta.txt': 'z', '_meta/build.json': '{}', '_meta/redirects.json': '{}', '.DS_Store': 'x', 'place/._index.html': 'x' });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const manifest = await makeManifest(dir);
  assert.equal(manifest.v, 1);
  assert.deepEqual(Object.keys(manifest.files), ['Zeta.txt', 'assets/site.css', 'index.html', 'place/aswan/index.html']);
  assert.deepEqual(manifest.files['index.html'], { h: sha256('home'), n: 4 });
  assert.deepEqual(manifest.files['place/aswan/index.html'], { h: sha256('aswan'), n: 5 });
  assert.deepEqual(Object.keys(manifest.files), [...Object.keys(manifest.files)].sort(byCodeUnit));
});

test('the same folder gives the same bytes', async (t) => {
  const dir = await tree({ 'b.html': 'b', 'a.html': 'a', 'c/d.json': '{}' });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = manifestText(await writeManifest(dir));
  const onDisk = await readFile(join(dir, MANIFEST_PATH), 'utf8');
  // Writing the manifest does not change the manifest: _meta/ is not listed.
  const second = manifestText(await writeManifest(dir));
  assert.equal(first, onDisk);
  assert.equal(first, second);
  assert.ok(first.endsWith('}\n'));
  assert.deepEqual(parseManifest(first), JSON.parse(first));
});

test('a file that the host could not serve stops the tool', async (t) => {
  for (const name of ['a b.html', 'é.html', 'media/x.avif', 'tiles/x.pmtiles', 'api/graph/x.json', '.env']) {
    const dir = await tree({ 'index.html': 'home', [name]: 'x' });
    t.after(() => rm(dir, { recursive: true, force: true }));
    await assert.rejects(makeManifest(dir), /cannot be published/, name);
  }
});

test('a link in the build stops the tool', async (t) => {
  const dir = await tree({ 'index.html': 'home' });
  t.after(() => rm(dir, { recursive: true, force: true }));
  await symlink(join(dir, 'index.html'), join(dir, 'link.html'));
  await assert.rejects(listFiles(dir), /neither a file nor a folder/);
});

test('a text that is not a manifest is refused', () => {
  assert.throws(() => parseManifest('nope'), /is not JSON/);
  assert.throws(() => parseManifest('{"v":2,"files":{}}'), /version 1/);
  assert.throws(() => parseManifest('{"v":1,"files":[]}'), /version 1/);
  assert.throws(() => parseManifest('{"v":1,"files":{"a":{"h":"abc","n":1}}}'), /entry of "a"/);
  assert.throws(() => parseManifest(`{"v":1,"files":{"a":{"h":"${'a'.repeat(64)}","n":-1}}}`), /entry of "a"/);
  assert.equal(Object.keys(parseManifest(`{"v":1,"files":{"a":{"h":"${'a'.repeat(64)}","n":0}}}`).files).length, 1);
});

test('the command writes the manifest of a folder', async (t) => {
  const dir = await tree({ 'index.html': 'home', '404.html': 'no' });
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = execFileSync(process.execPath, ['tools/deploy/manifest.mjs', dir], { encoding: 'utf8', cwd: new URL('../../', import.meta.url) });
  assert.match(out, /2 files, 6 bytes/);
  assert.deepEqual(Object.keys(JSON.parse(await readFile(join(dir, MANIFEST_PATH), 'utf8')).files), ['404.html', 'index.html']);
  await writeFile(join(dir, 'bad name.html'), 'x');
  assert.throws(() => execFileSync(process.execPath, ['tools/deploy/manifest.mjs', dir], { encoding: 'utf8', stdio: 'pipe', cwd: new URL('../../', import.meta.url) }), /cannot be published/);
});
