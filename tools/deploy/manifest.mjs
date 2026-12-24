#!/usr/bin/env node
// Makes dist/_meta/manifest.json: the SHA-256 and the size of every file of the build. The build calls it as its
// last step. The publisher compares this manifest with the manifest of the last deploy and uploads only what
// differs, so the manifest is the inventory: nothing in the bucket is ever listed.
//
//   node tools/deploy/manifest.mjs <folder>          (the folder is dist/ unless another is given)
//
// The format, with the keys sorted:
//   {"v":1,"files":{"<path relative to the folder>":{"h":"<sha256 hex of the bytes>","n":<bytes>}}}
// It lists every file of the folder except the files under _meta/ (the build's own notes) and the side files that
// macOS adds (.DS_Store, ._name). A file whose name the host could not serve stops the tool: see isServableFile in
// workers/site/src/route.js.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isServableFile, isShadowed } from '../../workers/site/src/route.js';
import { isMain } from './lib/args.mjs';
import { runPool } from './lib/pool.mjs';

export const MANIFEST_PATH = '_meta/manifest.json';
const STREAM_ABOVE = 16 * 1024 * 1024;
const isSideFile = (name) => name === '.DS_Store' || name.startsWith('._');

/** Sorts by code unit, so the order is the same on every machine and in every locale. */
export const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Every file under `dir`, as paths relative to it with forward slashes, sorted. Skips _meta/ at the top. */
export async function listFiles(dir) {
  const found = [];
  async function walk(folder, prefix) {
    const entries = await readdir(folder, { withFileTypes: true });
    for (const entry of entries) {
      if (isSideFile(entry.name)) continue;
      const path = `${prefix}${entry.name}`;
      if (entry.isDirectory()) {
        if (path !== '_meta') await walk(join(folder, entry.name), `${path}/`);
      } else if (entry.isFile()) found.push(path);
      else throw new Error(`${path} is neither a file nor a folder (a link, perhaps): the build must write plain files`);
    }
  }
  await walk(dir, '');
  return found.sort(byCodeUnit);
}

/** The SHA-256 (hexadecimal) and the size of one file. A large file is read as a stream. */
export async function hashFile(file) {
  const hash = createHash('sha256');
  if ((await stat(file)).size > STREAM_ABOVE) {
    let n = 0;
    for await (const chunk of createReadStream(file)) {
      hash.update(chunk);
      n += chunk.length;
    }
    return { h: hash.digest('hex'), n };
  }
  const bytes = await readFile(file);
  return { h: hash.update(bytes).digest('hex'), n: bytes.length };
}

/** The manifest of a folder, as an object with sorted keys. */
export async function makeManifest(dir) {
  const paths = await listFiles(dir);
  const refused = [];
  for (const path of paths) {
    if (!isServableFile(path)) refused.push(`${path}: the name has a character or a part that the host does not serve`);
    else if (isShadowed(path)) refused.push(`${path}: this address belongs to the media, the tiles, the graph service or the deploy tools, so the file would never be served`);
  }
  if (refused.length) {
    throw new Error(`${refused.length} file(s) of the build cannot be published:\n${refused.slice(0, 20).map((r) => `  ${r}`).join('\n')}${refused.length > 20 ? `\n  ... and ${refused.length - 20} more` : ''}`);
  }
  const entries = new Array(paths.length);
  await runPool(paths, async (path, i) => {
    entries[i] = await hashFile(join(dir, path));
  }, { concurrency: 16 });
  const files = {};
  paths.forEach((path, i) => {
    files[path] = entries[i];
  });
  return { v: 1, files };
}

/** One line of JSON with a line end: the same bytes for the same folder. */
export const manifestText = (manifest) => `${JSON.stringify(manifest)}\n`;

/** Makes the manifest of `dir` and writes it to <dir>/_meta/manifest.json. Returns the manifest. */
export async function writeManifest(dir) {
  const manifest = await makeManifest(dir);
  await mkdir(join(dir, '_meta'), { recursive: true });
  await writeFile(join(dir, MANIFEST_PATH), manifestText(manifest));
  return manifest;
}

/** Reads a manifest and refuses anything that does not have the form above. */
export function parseManifest(text, name = 'the manifest') {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    throw new Error(`${name} is not JSON`);
  }
  if (!manifest || manifest.v !== 1 || typeof manifest.files !== 'object' || manifest.files === null || Array.isArray(manifest.files)) {
    throw new Error(`${name} is not a manifest of version 1 ({"v":1,"files":{...}})`);
  }
  for (const [path, entry] of Object.entries(manifest.files)) {
    if (!entry || typeof entry.h !== 'string' || !/^[0-9a-f]{64}$/.test(entry.h) || !Number.isSafeInteger(entry.n) || entry.n < 0) {
      throw new Error(`${name}: the entry of "${path}" is not {"h":"<sha256 hex>","n":<bytes>}`);
    }
  }
  return manifest;
}

if (isMain(import.meta.url)) {
  const dir = process.argv[2] ?? 'dist';
  try {
    const started = performance.now();
    const manifest = await writeManifest(dir);
    const entries = Object.values(manifest.files);
    const bytes = entries.reduce((sum, e) => sum + e.n, 0);
    console.log(`${join(dir, MANIFEST_PATH)}: ${entries.length} files, ${bytes} bytes, in ${Math.round(performance.now() - started)} ms`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
