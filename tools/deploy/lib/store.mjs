// What the publishers know of the bucket: a store with five calls. Every call is checked by the guard before it
// reaches the S3 client, so no code above it can read, write or delete a key outside egypt/. The store also counts
// the Class A operations (the writes that R2 bills) that it has made.
import { createHash } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import { assertBucket, assertKey } from './guard.mjs';
import { FinalError } from './pool.mjs';

/** A file above this size is uploaded in parts. */
export const MULTIPART_BYTES = 64 * 1024 * 1024;
/** The size of a part. R2 wants every part but the last to have the same size. */
export const PART_BYTES = 32 * 1024 * 1024;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** How many Class A operations the upload of one file of `size` bytes costs. */
export function classAOf(size, { multipartBytes = MULTIPART_BYTES, partBytes = PART_BYTES } = {}) {
  return size > multipartBytes ? Math.ceil(size / partBytes) + 2 : 1;
}

/** Reads `length` bytes of a file from `offset`. */
async function readRange(file, offset, length) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(length);
    let done = 0;
    while (done < length) {
      const { bytesRead } = await handle.read(buffer, done, length - done, offset + done);
      if (bytesRead === 0) throw new FinalError(`${file} ends before byte ${offset + length}`);
      done += bytesRead;
    }
    return buffer;
  } finally {
    await handle.close();
  }
}

/**
 * Wraps an S3 client (lib/s3.mjs, or a stand-in) as a store:
 *   readJson(key)                      the parsed object, or null when the key is not there
 *   writeJson(key, value)              one write
 *   uploadFile(key, source, options)   source = { file, offset, size, sha256 }: a file, or a part of one (a member
 *                                      of a tar pack). The bytes are checked against sha256 before they leave.
 *   remove(key)                        one delete (free on R2)
 *   classA                             the Class A operations made so far
 */
export function createStore(s3, { multipartBytes = MULTIPART_BYTES, partBytes = PART_BYTES } = {}) {
  assertBucket(s3.bucket);
  const store = {
    bucket: s3.bucket,
    classA: 0,
    async readJson(key) {
      const bytes = await s3.getObject(assertKey(key));
      if (bytes === null) return null;
      try {
        return JSON.parse(Buffer.from(bytes).toString('utf8'));
      } catch {
        throw new FinalError(`${key} is in the bucket and is not JSON: look at it before publishing over it`);
      }
    },
    async writeJson(key, value) {
      const bytes = Buffer.from(JSON.stringify(value));
      await s3.putObject(assertKey(key), bytes, { contentType: 'application/json; charset=utf-8', sha256: sha256(bytes) });
      store.classA += 1;
    },
    async uploadFile(key, { file, offset = 0, size, sha256: expected }, { contentType }) {
      assertKey(key);
      if (size <= multipartBytes) {
        const bytes = offset === 0 ? await readFile(file) : await readRange(file, offset, size);
        if (bytes.length !== size) throw new FinalError(`${file} has ${bytes.length} bytes, not the ${size} its manifest gives`);
        const actual = sha256(bytes);
        if (expected && actual !== expected) throw new FinalError(`${key}: the bytes of ${file} do not have the SHA-256 that the manifest gives`);
        await s3.putObject(key, bytes, { contentType, sha256: actual });
        store.classA += 1;
        return;
      }
      // A large file goes up in parts. The whole file is hashed first, so nothing is sent of a file that is wrong.
      if (expected) {
        const hash = createHash('sha256');
        for (let at = 0; at < size; at += partBytes) hash.update(await readRange(file, offset + at, Math.min(partBytes, size - at)));
        if (hash.digest('hex') !== expected) throw new FinalError(`${key}: the bytes of ${file} do not have the SHA-256 that the manifest gives`);
      }
      const uploadId = await s3.createMultipartUpload(key, { contentType });
      store.classA += 1;
      let finished = false;
      try {
        const etags = [];
        for (let at = 0, part = 1; at < size; at += partBytes, part++) {
          const bytes = await readRange(file, offset + at, Math.min(partBytes, size - at));
          etags.push(await s3.uploadPart(key, uploadId, part, bytes, { sha256: sha256(bytes) }));
          store.classA += 1;
        }
        await s3.completeMultipartUpload(key, uploadId, etags);
        store.classA += 1;
        finished = true;
      } finally {
        // An upload that is not finished is given up, so that its parts are not kept and billed.
        if (!finished) await s3.abortMultipartUpload(key, uploadId).catch(() => {});
      }
    },
    async remove(key) {
      await s3.deleteObject(assertKey(key));
    },
  };
  return store;
}
