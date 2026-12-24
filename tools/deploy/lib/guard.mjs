// The guard that keeps this museum inside its own folder of a bucket it shares with islam.museum. Every call the
// deploy tools make to the bucket passes through assertKey (see store.mjs), whatever the code above it asks for.
import { PREFIX, isServableFile } from '../../../workers/site/src/route.js';
import { BUCKETS } from './environments.mjs';

/** Refuses any bucket but the museum's own two. The name must match exactly: no prefix, no look-alike. */
export function assertBucket(bucket) {
  if (!BUCKETS.includes(bucket)) throw new Error(`refusing the bucket "${bucket}": the museum publishes only to ${BUCKETS.join(' or ')}`);
  return bucket;
}

/** The folders of egypt/ that the tools write to. */
export const FOLDERS = Object.freeze(['site', 'media', 'tiles', '_meta']);

/**
 * Refuses any key that is not plainly inside one of the museum's folders: egypt/site/, egypt/media/, egypt/tiles/
 * or egypt/_meta/. After the folder, a key is letters, digits, dot, dash, underscore, tilde and slash; it has no
 * empty part, no "." or ".." part and no hidden part. So a key can neither leave the folder nor name an object that
 * the Worker could not serve.
 */
export function assertKey(key) {
  const ok = typeof key === 'string' && key.startsWith(PREFIX) && key.length <= 1000
    && FOLDERS.some((folder) => key.startsWith(`${PREFIX}${folder}/`) && isServableFile(key.slice(PREFIX.length + folder.length + 1)));
  if (!ok) throw new Error(`refusing to touch "${key}": it is not a plain key under ${PREFIX}`);
  return key;
}
