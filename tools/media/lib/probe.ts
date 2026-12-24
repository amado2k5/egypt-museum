// The probe index: the pixel size of every harvested picture, read once from the file header.
// It is a work file (`$EGYPT_WORK/media-work/probe.jsonl`), not in git. The ingest tools read it to write the
// `file` of a media record; the derive tool reads it to find the original of a record.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from '../../ingest/lib/jsonl.ts';
import { WORK } from '../../ingest/lib/paths.ts';

export type Probe = {
  base: string; path: string; source: string;
  /** Width and height in pixels as the picture is shown (after the rotation that its EXIF data asks for). */
  ow?: number; oh?: number;
  bytes?: number; format?: string; pages?: number;
  /** Set when the header could not be read: the file is not a picture (for example a saved error page). */
  err?: string;
};

export const MEDIA_WORK = join(WORK, 'media-work');
export const PROBE_FILE = join(MEDIA_WORK, 'probe.jsonl');
/** Pictures that the derive tool could not make. The ingest tools write no media record for them. */
export const FAILED_FILE = join(MEDIA_WORK, 'derive-failed.jsonl');

export function loadProbe(): Map<string, Probe> {
  const out = new Map<string, Probe>();
  if (existsSync(PROBE_FILE)) for (const p of readJsonl<Probe>(PROBE_FILE)) out.set(p.base, p);
  return out;
}

export function loadFailed(): Set<string> {
  const out = new Set<string>();
  if (existsSync(FAILED_FILE)) for (const f of readJsonl<{ base: string }>(FAILED_FILE)) out.add(f.base);
  return out;
}

/** Pictures smaller than this on their longer side are not worth a media record (icons, error images). */
export const MIN_SIDE = 200;

/** The probe entries that may become media records: readable, large enough, and not failed in the derive run. */
export function usablePictures(): Map<string, Probe> {
  const failed = loadFailed();
  const out = new Map<string, Probe>();
  for (const [base, p] of loadProbe()) {
    if (p.err || !p.ow || !p.oh || failed.has(base)) continue;
    if (Math.max(p.ow, p.oh) < MIN_SIDE) continue;
    out.set(base, p);
  }
  return out;
}
