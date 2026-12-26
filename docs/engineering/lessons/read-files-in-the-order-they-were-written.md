# Read many small files from a turning disk in the order in which they were written

Summary: a tool that walks folders reads a turning disk at 15 to 50 files in a second; read the same files first in the order in which they were written, and they come at 300 to 440 in a second and lie in memory for the tool.

**What happened.** The full build of islam.museum writes 767,000 files. Its output lay on the LaCie, because it is larger than a RAM disk may be. The search tool (Pagefind) then had to read 109,000 pages for each of seven languages. After 30 minutes it still
walked through the first folder. The disk did about 100 reads of 4 kB in a second: the file system gives the names of a folder in an order of its own, and the head jumped for each one.

**What we did.** The log of the build names every page in the order in which it was written. A small script read the files in this order with 32 readers at once. The disk then gave 38 to 68 MB in a second. macOS keeps what was read in its free memory, so Pagefind found
the pages there and went on at once. The script stayed one language ahead and would have stopped when less than 25 % of the memory was free.

**What to do.**

- Before you wait for a slow tool, look at the disk (`iostat -d -w 4`): many small reads and few megabytes mean a walk in the wrong order.
- Measure 3,000 files in the order of writing first. If that is ten times faster, warm the memory in front of the tool. Nothing in the tool or in its output changes.

**A limit.** On 25 December 2026 the 32 readers, the search tool and a build of this museum ran together, and the system had no file handles left. Run one of them at a time, and read `sysctl kern.num_files kern.maxfiles` first.
