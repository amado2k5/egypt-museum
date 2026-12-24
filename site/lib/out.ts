// Writes the built files and remembers the hash and size of each, for the manifest.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export class Out {
  readonly dir: string;
  readonly files = new Map<string, { h: string; n: number }>();
  private made = new Set<string>();

  /** `keep` leaves the folder as it is (used to write the styles and scripts again on top of a finished build). */
  constructor(dir: string, keep = false) {
    this.dir = dir;
    // The folder itself stays (it can be a link to a faster disk); a new build empties it.
    mkdirSync(dir, { recursive: true });
    if (!keep) for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
  }

  /** Writes one file. `path` is relative to the output folder and uses forward slashes. */
  write(path: string, body: string | Buffer): void {
    if (this.files.has(path)) throw new Error(`Two pages want the same file: ${path}`);
    const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
    const full = join(this.dir, path);
    const d = dirname(full);
    if (!this.made.has(d)) { mkdirSync(d, { recursive: true }); this.made.add(d); }
    writeFileSync(full, buf);
    this.files.set(path, { h: createHash('sha256').update(buf).digest('hex'), n: buf.length });
  }

  /** Writes the page at an address that ends with a slash: `/person/x/` → `person/x/index.html`. */
  page(url: string, html: string): void {
    if (!url.startsWith('/') || !url.endsWith('/')) throw new Error(`A page address must start and end with "/": ${url}`);
    this.write(`${url.slice(1)}index.html`, html);
  }

  has(path: string): boolean {
    return this.files.has(path);
  }
}
