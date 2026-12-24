// The plan of the media packs. Pure functions: no file access.
//
// A pack is a tar file of derivatives. The packs are release assets, so each must stay below 2 GiB; the limit
// here is 1.9 GB. The rules of the plan:
//   1. A file that is in the index, with the same hash, stays in its pack.
//   2. New files go into new packs, in the order of their keys. An old pack is never filled up, so an old pack
//      stays the same, byte for byte, when pictures are only added.
//   3. A file that left (its picture was removed, or was flagged and must not be shown) or changed leaves its
//      pack. That pack is written again without it. A changed file counts as a new file.
// So every pack holds exactly the files that the index gives to it, and nothing else.

/** One derivative: its key below `/media/`, its SHA-256 and its size in bytes. */
export type FileEntry = { k: string; h: string; n: number };
/** One line of the index: the file and the pack that holds it. */
export type IndexLine = FileEntry & { p: string };

export const PACK_LIMIT = 1_900_000_000;

export type PackPlan = {
  /** The new index, sorted by key. */
  lines: IndexLine[];
  /** Packs to write: every new pack, and every old pack that lost a file. */
  write: string[];
  /** Old packs that stay as they are. */
  keep: string[];
  /** Old packs that have no file left. Their numbers are not used again. */
  drop: string[];
};

/** The size of a tar file that holds files of these sizes: a 512-byte header and padded data each, and the end mark. */
export function tarBytes(sizes: number[]): number {
  return sizes.reduce((sum, n) => sum + 512 + Math.ceil(n / 512) * 512, 1024);
}

/** The name of a pack. `prefix` is that of its family (pack-family.ts). */
export function packName(n: number, prefix = 'pack'): string {
  return `${prefix}-${String(n).padStart(4, '0')}.tar`;
}

export function packNumber(name: string, prefix = 'pack'): number {
  const m = new RegExp(`^${prefix}-(\\d{4,})\\.tar$`).exec(name);
  if (!m) throw new Error(`"${name}" is not the name of a pack`);
  return Number(m[1]);
}

const byKey = (a: { k: string }, b: { k: string }) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0);

/**
 * Plans the packs. `old` is the index as it is in git, `now` is every file that must be published.
 * `lastNumber` is the highest pack number ever used (from `packs.json`); new packs get the numbers after it.
 * Both lists hold the files of one family of packs, and `prefix` is the prefix of its packs.
 */
export function planPacks(old: IndexLine[], now: FileEntry[], limit = PACK_LIMIT, lastNumber = 0, prefix = 'pack'): PackPlan {
  const wanted = new Map<string, FileEntry>();
  for (const f of now) {
    if (wanted.has(f.k)) throw new Error(`The file ${f.k} is listed twice`);
    wanted.set(f.k, f);
  }
  const kept: IndexLine[] = [];
  const touched = new Set<string>();
  const oldPacks = new Set<string>();
  for (const o of old) {
    oldPacks.add(o.p);
    const f = wanted.get(o.k);
    if (f && f.h === o.h && f.n === o.n) kept.push(o);
    else touched.add(o.p);
  }
  const keptKeys = new Set(kept.map((l) => l.k));
  const fresh = now.filter((f) => !keptKeys.has(f.k)).sort(byKey);
  let number = Math.max(lastNumber, ...[...oldPacks].map((p) => packNumber(p, prefix)), 0);
  const added: IndexLine[] = [];
  const newPacks: string[] = [];
  let room = 0;
  for (const f of fresh) {
    const size = 512 + Math.ceil(f.n / 512) * 512;
    if (size + 1024 > limit) throw new Error(`The file ${f.k} (${f.n} bytes) is larger than a pack`);
    if (size > room) {
      number++;
      newPacks.push(packName(number, prefix));
      room = limit - 1024;
    }
    room -= size;
    added.push({ ...f, p: packName(number, prefix) });
  }
  const withFiles = new Set(kept.map((l) => l.p));
  const sorted = [...oldPacks].sort();
  return {
    lines: [...kept, ...added].sort(byKey),
    write: [...sorted.filter((p) => touched.has(p) && withFiles.has(p)), ...newPacks],
    keep: sorted.filter((p) => !touched.has(p)),
    drop: sorted.filter((p) => touched.has(p) && !withFiles.has(p)),
  };
}
