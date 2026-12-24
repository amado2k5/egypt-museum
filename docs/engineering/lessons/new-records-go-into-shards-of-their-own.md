Summary: thousands of new objects in the shards of a source would have moved every old line to another file; a second set of shards kept the change readable.

# New records go into shards of their own

**What happened (24 December 2026).** The shards of a source are filled in the order of the ids and cut at 6 MiB. 6,000 new
objects of the Met lie between the old ones, so almost every old line would have moved into another shard. The change would
have been 60 MB of moved lines with the new ones hidden in it, and every branch that touches an object of the Met would have
met a conflict.

**The approach that worked.** The common part of the object tools (`tools/ingest/objects/lib.ts`) takes a second name of
shards for a record (`shard`). The old objects stay in `met-NN.jsonl`, the later ones are in `met-later-NN.jsonl`. One
tool writes both, so the ids, the checks and the run are the same. `git diff` shows that no old line changed.

**How to apply.** Before a large import, ask what its diff will look like. If a reader cannot see in it what is new and what
changed, choose another place for the new lines.
