// The widths of the derivatives of one picture. Pure functions: no file access.

/** The standard widths of a derivative, in pixels. */
export const WIDTHS = [400, 960, 1920] as const;
/** The width of the blurred preview that stands behind the human-remains notice. */
export const VEIL_WIDTH = 64;

/**
 * The widths to make for an original of the width `ow`. A picture is never enlarged: the standard widths below the
 * original width, then the original width itself when it is at most 1920. A 900 px original gives [400, 900].
 */
export function widthsFor(ow: number): number[] {
  if (!Number.isInteger(ow) || ow < 1) return [];
  const top = WIDTHS[WIDTHS.length - 1];
  const out: number[] = WIDTHS.filter((w) => w < ow && w < top);
  out.push(Math.min(ow, top));
  return out;
}

/** The key of a derivative below `/media/`: `met/546454-960.avif`. */
export function fileKey(base: string, width: number | 'veil', fmt: string): string {
  return `${base}-${width}.${fmt}`;
}

/** The keys of every derivative of a media record's file. Human remains also get the veil. */
export function keysOf(file: { base: string; w: number[]; fmt: string }, veil: boolean): string[] {
  const keys = file.w.map((w) => fileKey(file.base, w, file.fmt));
  if (veil) keys.push(fileKey(file.base, 'veil', file.fmt));
  return keys;
}
