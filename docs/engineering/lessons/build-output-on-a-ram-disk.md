Summary: when builds crawl, look at the disk before the code; build output belongs on the RAM disk (`sh tools/dev/ramdisk.sh`).

On 24 December 2026 a full build took 94 to 375 seconds, and one run used 2% of a processor for eight minutes.
The generator was not slow: the external drive was busy with the helper agents' image and tile work, and every
small file of `dist/` waited for it. On a 3 GB RAM disk the same build took 19 seconds.

How to apply:
- Run `sh tools/dev/ramdisk.sh` once after a restart of the Mac. It makes `/Volumes/egypt-ram` and links `dist/`.
- The RAM disk is only for output that a build makes again. Records, fonts, media and work files stay on the LaCie.
- A process that uses little processor time and makes no progress is waiting for the disk; check `iostat` before
  changing code.
- The build empties the folder it writes to and keeps the folder itself, so the link survives a build.
