// Reads a .tar.gz file entry by entry without unpacking it to disk.
import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';

export type TarEntry = { name: string; data: Buffer };

function text(b: Buffer): string {
  const end = b.indexOf(0);
  return b.subarray(0, end === -1 ? b.length : end).toString('utf8');
}

/** The path that a pax header gives to the next entry, if it gives one. */
export function paxPath(data: Buffer): string | undefined {
  // Records are "<length> <key>=<value>\n".
  let pos = 0;
  while (pos < data.length) {
    const space = data.indexOf(0x20, pos);
    if (space === -1) break;
    const len = Number(data.subarray(pos, space).toString('ascii'));
    if (!Number.isInteger(len) || len <= 0) break;
    const record = data.subarray(space + 1, pos + len - 1).toString('utf8');
    const eq = record.indexOf('=');
    if (eq !== -1 && record.slice(0, eq) === 'path') return record.slice(eq + 1);
    pos += len;
  }
  return undefined;
}

/**
 * The regular files of a .tar.gz whose name passes `want`, in the order of the archive. The data of other files
 * is skipped without being kept. Long names in the GNU form and in the pax form are understood.
 */
export async function* tarEntries(file: string, want: (name: string) => boolean): AsyncGenerator<TarEntry> {
  const stream = createReadStream(file).pipe(createGunzip());
  let pending: Buffer = Buffer.alloc(0);
  let longName: string | undefined;
  let cur: { name: string; type: string; size: number; left: number; parts: Buffer[] | null } | null = null;
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    let pos = 0;
    for (;;) {
      if (!cur) {
        if (pending.length - pos < 512) break;
        const h = pending.subarray(pos, pos + 512);
        pos += 512;
        if (h.every((b) => b === 0)) continue;
        const size = parseInt(text(h.subarray(124, 136)).trim() || '0', 8);
        const type = String.fromCharCode(h[156] || 0x30);
        const prefix = text(h.subarray(345, 500));
        const name = longName ?? (prefix ? `${prefix}/${text(h.subarray(0, 100))}` : text(h.subarray(0, 100)));
        const meta = type === 'L' || type === 'x';
        if (!meta && type !== 'g') longName = undefined;
        const keep = meta || (type === '0' && want(name));
        cur = { name, type, size, left: Math.ceil(size / 512) * 512, parts: keep ? [] : null };
      }
      if (cur.left > 0) {
        const take = Math.min(cur.left, pending.length - pos);
        if (take === 0) break;
        if (cur.parts) cur.parts.push(pending.subarray(pos, pos + take));
        cur.left -= take;
        pos += take;
        if (cur.left > 0) break;
      }
      const done = cur;
      cur = null;
      if (!done.parts) continue;
      const data = Buffer.concat(done.parts).subarray(0, done.size);
      if (done.type === 'L') longName = text(data);
      else if (done.type === 'x') longName = paxPath(data) ?? longName;
      else yield { name: done.name, data };
    }
    pending = pending.subarray(pos);
  }
}
