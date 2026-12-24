// The format and the settings of every derivative. Chosen by the benchmark of 23 December 2026
// (tools/media/benchmark.ts; the numbers are in docs/engineering/08-media.md). Changing a value here changes the
// bytes of new files only: files that exist are never made again, so their names and hashes stay as they are.
export const FORMAT = 'avif';
export const ENCODE = { quality: 60, effort: 2, chromaSubsampling: '4:4:4' } as const;
/** The blurred preview behind the human-remains notice: 64 px wide, blurred, low quality. Nothing can be made out. */
export const VEIL = { sigma: 5, quality: 40, effort: 2 } as const;
/** A picture with more pixels than this is not read (a guard for memory): 500 million. */
export const MAX_PIXELS = 500_000_000;
