// Which files a media record publishes. Pure functions: no file access.
import type { Rec } from '../../ingest/lib/types.ts';
import { keysOf } from './widths.ts';

/** True for a picture that must never be made, packed or shown. */
export function isHidden(rec: Pick<Rec, 'flags'>): boolean {
  return Boolean(rec.flags?.includes('prophet-depiction'));
}

/** The base of a media record's picture: from its file, or, for a hidden picture, from `x.base`. */
export function baseOf(rec: Pick<Rec, 'file' | 'x'>): string | undefined {
  const x = (rec.x as { base?: unknown } | undefined)?.base;
  return rec.file?.base ?? (typeof x === 'string' ? x : undefined);
}

/** The kinds of media record that open, turn or play, and the one type of file that each may have. */
export const PLAY_TYPES: Readonly<Record<string, string>> = { model: '.glb', film: '.mp4', sound: '.m4a' };

/**
 * The name of a record's original in the probe index. Most pictures are published under the name that the harvest
 * gives them. A plate is published under the number of its library, and `x.original` names the harvested file.
 */
export function originalOf(rec: Pick<Rec, 'file' | 'x'>): string | undefined {
  const x = (rec.x as { original?: unknown } | undefined)?.original;
  return typeof x === 'string' ? x : rec.file?.base;
}

/**
 * The key of the preview card of a picture (`share/met/546454.jpg`, tools/media/share.ts), or nothing: a hidden
 * picture has none, and human remains are never sent into a chat where nobody chose to see them.
 */
export function shareKey(rec: Pick<Rec, 'file' | 'flags'>): string | undefined {
  return rec.file?.base && !isHidden(rec) && !rec.flags?.includes('human-remains') ? `share/${rec.file.base}.jpg` : undefined;
}

/**
 * The keys of the files that a media record publishes: one for each width of its picture, the veil for human
 * remains, the preview card, and the model, film or sound itself. A hidden picture publishes nothing.
 */
export function publishedKeys(rec: Pick<Rec, 'file' | 'play' | 'flags'>): string[] {
  if (isHidden(rec)) return [];
  const keys = rec.file
    ? keysOf({ base: rec.file.base, w: rec.file.w ?? [], fmt: rec.file.fmt }, Boolean(rec.flags?.includes('human-remains')))
    : [];
  const card = shareKey(rec);
  if (card) keys.push(card);
  if (rec.play) keys.push(rec.play.key);
  return keys;
}

/** True when a key of the index belongs to the picture with this base: `met/5-960.avif` belongs to `met/5`. */
export function keyOfBase(key: string, base: string): boolean {
  return key === `share/${base}.jpg` || key.startsWith(base + '-') && /^(?:\d+|veil)\.[a-z0-9]+$/.test(key.slice(base.length + 1));
}

/** The base of a key: `met/546454-960.avif` and `share/met/546454.jpg` give `met/546454`. */
export function baseOfKey(key: string): string {
  if (key.startsWith('share/')) return key.slice('share/'.length).replace(/\.jpg$/, '');
  return key.replace(/-(?:\d+|veil)\.[a-z0-9]+$/, '');
}
