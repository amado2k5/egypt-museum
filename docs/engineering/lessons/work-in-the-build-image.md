Summary: do all repository work in the clone at /Volumes/egypt-build/egypt-museum (APFS image); the exFAT folder is for harvested material only.

The LaCie is exFAT: no symbolic links, slow with many small files, and macOS adds `._*` files beside everything.
The APFS sparse image `/Volumes/LaCie/egypt-build.sparsebundle` mounts at `/Volumes/egypt-build`.

How to apply:
- If `/Volumes/egypt-build` is missing: `hdiutil attach /Volumes/LaCie/egypt-build.sparsebundle`.
- `node_modules`, `dist/`, unpacked corpora and browser downloads for tests stay inside the image.
- Read harvested material from `/Volumes/LaCie/egypt-museum-raw/` (set `EGYPT_RAW` to it); never write build
  output there.
- The desktop app blocks the Write tool for paths in the base checkout `/Volumes/LaCie/egypt-museum-raw/…`
  outside the session worktree. That is why the live board is in the worktree's `making-of/live/` (decision D33).
