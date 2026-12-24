Summary: a command of this repository that does not know `--help` starts its real work; read the head of the file instead, and give a new command its own work folder.

On 24 December 2026 a helper typed `node tools/media/pack.ts --help` to see the options. The tool did not know
`--help`, said nothing about it, and began to hash the 42,000 pictures of the shared work folder, because
`EGYPT_WORK` was not set. It was stopped before it wrote anything. Another helper was packing in the same folder at the
time.

How to apply:
- The options of a tool are in the first lines of its file. Read them there.
- Set `EGYPT_WORK` to a folder of your own before you run a tool of `tools/media/` or `tools/ingest/`, and use `--dry`
  first when the tool has it.
- When you write a tool, stop on an option that it does not know. `pack.ts` does so now, and a test holds it to it.
