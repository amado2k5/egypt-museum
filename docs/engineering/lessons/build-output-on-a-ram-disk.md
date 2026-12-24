Summary: when builds or searches crawl, look at the disk before the code; build output, and a read-only copy of the library index, belong on a RAM disk (`sh tools/dev/ramdisk.sh`, `EGYPT_INDEX`).

On 24 December 2026 a full build took 94 to 375 seconds, and one run used 2% of a processor for eight minutes.
The generator was not slow: the external drive was busy with the helper agents' image and tile work, and every
small file of `dist/` waited for it. On a 3 GB RAM disk the same build took 19 seconds.

How to apply:
- Run `sh tools/dev/ramdisk.sh` once after a restart of the Mac. It makes `/Volumes/egypt-ram` and links `dist/`.
- The RAM disk is only for output that a build makes again. Records, fonts, media and work files stay on the LaCie.
- A process that uses little processor time and makes no progress is waiting for the disk; check `iostat` before
  changing code.
- The build empties the folder it writes to and keeps the folder itself, so the link survives a build.

**The library index too (24 December 2026, afternoon).** The index is one SQLite file of 6 GB on the LaCie. When five helpers
searched it, built sites and checked data at the same time, a check that takes 18 seconds took 389, `git add` took minutes, and
the local Workers runtime did not start within the 180 seconds of its test. The processor was free: the processes stood in the state
`U` of `ps`, which means that they wait for the disk. The citation tools read the path in `EGYPT_INDEX`, so the writers now use a copy:

```
hdiutil attach -nomount ram://16777216                      # 8 GB; then: diskutil erasevolume APFS <name> <device>
sqlite3 "file:$EGYPT_RAW/index/books.sqlite?mode=ro" ".backup /Volumes/<name>/books.sqlite"
export EGYPT_INDEX=/Volumes/<name>/books.sqlite
```

- Copy with `.backup`, not with `cp`: the copy is consistent even when a tool writes to the index at that moment.
- Only one tool writes to the index on the LaCie. After it adds books, make the copy again.
