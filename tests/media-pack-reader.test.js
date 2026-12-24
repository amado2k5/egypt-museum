// The packs that tools/media/pack.ts writes are read by the publisher (tools/deploy/publish-media.mjs).
// This test writes a pack with the writer's own functions and reads it with the publisher's reader.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readTarIndex } from '../tools/deploy/lib/tar.mjs';
import { loadMediaIndex, mediaKey } from '../tools/deploy/publish-media.mjs';
import { PACK_LIMIT } from '../tools/media/lib/pack-plan.ts';
import { tarBytes } from '../tools/media/lib/pack-plan.ts';
import { TAR_END, tarHeader, tarPadding } from '../tools/media/lib/tar-write.ts';

test('the publisher reads every member of a pack that the pack writer made', async () => {
  const files = [
    ['commons/202031508-1920.avif', Buffer.alloc(1300, 7)],
    ['met/546454-400.avif', Buffer.from('small')],
    ['met/546454-veil.avif', Buffer.alloc(512, 1)],
    ['wellcome/a34vuwkz-960.avif', Buffer.alloc(0)],
  ];
  const parts = [];
  for (const [name, data] of files) parts.push(tarHeader(name, data.length), data, tarPadding(data.length));
  parts.push(TAR_END);
  const tar = Buffer.concat(parts);
  assert.equal(tar.length, tarBytes(files.map(([, data]) => data.length)));
  const dir = mkdtempSync(join(tmpdir(), 'pack-'));
  try {
    const file = join(dir, 'pack-0001.tar');
    writeFileSync(file, tar);
    const members = await readTarIndex(file);
    assert.deepEqual([...members.keys()], files.map(([name]) => name));
    const bytes = readFileSync(file);
    for (const [name, data] of files) {
      const { offset, size } = members.get(name);
      assert.equal(size, data.length);
      assert.deepEqual(bytes.subarray(offset, offset + size), data);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const INDEX = join(import.meta.dirname, '..', 'derived', 'media');

test('the publisher reads the pack index in git', { skip: !existsSync(join(INDEX, 'packs.json')) }, async () => {
  // loadMediaIndex refuses a key that is not a plain key under egypt/media/, a pack that packs.json does not
  // list, and a key that comes twice.
  const index = await loadMediaIndex(INDEX);
  assert.ok(index.files.size > 0);
  const count = new Map();
  for (const [k, entry] of index.files) {
    assert.equal(mediaKey(k), `egypt/media/${k}`);
    count.set(entry.p, (count.get(entry.p) ?? 0) + 1);
  }
  for (const [name, pack] of index.packs) {
    assert.equal(count.get(name), pack.files, `${name}: the number of files`);
    assert.ok(pack.bytes <= PACK_LIMIT, `${name} is above the limit`);
  }
});
