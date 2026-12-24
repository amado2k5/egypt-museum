// check:hygiene. Nothing that must stay out of git is in git: no harvested originals, no macOS side files,
// no file too large to review, no file name that breaks on another file system.
import { size, trackedFiles, type Check, type Problem } from './lib.ts';

// Originals (books, scans, archives, raw media) never enter git. Media reach the site through R2.
const FORBIDDEN_EXT = new Set([
  'pdf', 'djvu', 'epub', 'mobi', 'tif', 'tiff', 'jp2', 'psd', 'zip', 'tar', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar',
  'mp3', 'mp4', 'mov', 'wav', 'flac', 'ogg', 'sqlite', 'db', 'pmtiles', 'mbtiles', 'glb', 'obj', 'stl',
]);
// Raster images are allowed only in these folders (small interface images and test fixtures).
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif']);
const IMAGE_OK = ['site/static/', 'tests/fixtures/', 'docs/making-of/'];
const MAX_BYTES = 9 * 1024 * 1024;
// Named exemptions from the size limit, each with its reason and its own ceiling.
// The harvest manifest is the groundwork's one growing file (one line per harvested file). GitHub refuses files
// above 100 MB, so it must be split before it reaches 90 MB.
const SIZE_EXEMPT: Record<string, number> = {
  'manifests/harvest_manifest.jsonl': 90 * 1024 * 1024,
};
// Names that Windows reserves, with or without an extension.
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

export const hygiene: Check = {
  name: 'hygiene',
  about: 'no originals, no side files, no oversized files, portable file names',
  run() {
    const problems: Problem[] = [];
    const seen = new Map<string, string>();
    for (const file of trackedFiles()) {
      const parts = file.split('/');
      const base = parts[parts.length - 1];
      const ext = base.includes('.') ? base.split('.').pop()!.toLowerCase() : '';
      if (base.startsWith('._') || base === '.DS_Store') {
        problems.push({ file, message: 'is a macOS side file; it must not be committed' });
      }
      if (FORBIDDEN_EXT.has(ext)) {
        problems.push({ file, message: `is a .${ext} file; originals and archives stay out of git` });
      }
      if (IMAGE_EXT.has(ext) && !IMAGE_OK.some((p) => file.startsWith(p))) {
        problems.push({ file, message: 'is a raster image outside the folders that allow one; media go to R2' });
      }
      const bytes = size(file);
      const limit = SIZE_EXEMPT[file] ?? MAX_BYTES;
      if (bytes > limit) {
        const mb = (n: number) => (n / 1048576).toFixed(1);
        problems.push({ file, message: `is ${mb(bytes)} MB; the limit for this file is ${mb(limit)} MB` });
      }
      for (const part of parts) {
        if (RESERVED.test(part)) problems.push({ file, message: `has the reserved name "${part}"` });
        if (/[<>:"\\|?*]/.test(part) || /[. ]$/.test(part)) {
          problems.push({ file, message: `has a name that is not legal on every file system: "${part}"` });
        }
      }
      const lower = file.toLowerCase();
      const twin = seen.get(lower);
      if (twin && twin !== file) problems.push({ file, message: `differs only by letter case from ${twin}` });
      seen.set(lower, file);
    }
    return problems;
  },
};
