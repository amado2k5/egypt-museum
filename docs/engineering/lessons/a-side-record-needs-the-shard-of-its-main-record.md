Summary: a record that a tool makes beside its main record needs the shard of that record; without it the record vanishes in every later run, and no test says so.

# A side record needs the shard of its main record

**What happened (24 December 2026).** The object tools write the objects of each museum into shards of that museum, and they
read the published shards to know what stood there. The tool for the Petrie Museum also writes 20 media records, one 3D scan
for each object. The code gave the shard of the source only to the objects. The media records had none, so they were
built and then not written, and the next run took the 20 models away from the museum. The run ended without an error.

A second loss of the same kind came from the input. A helper worked with an old index of the pictures. It did not know 6,349
newer files, and the tool dropped their records as "no file".

**Why nobody saw it.** The counts of the run named what was written, not what was missing. The check of lost addresses
looks at records with a page of their own.

**How to apply.**
- When a tool makes a second record beside the first, give it the shard in the same line (`this.shardOf.set(m.id, …)`).
- After each run compare the number of records of every class and source with the last published state, media too. A number
  that went down needs a reason that somebody can name.
- A work file that decides what is dropped has an age. Print its date and its count at the start of the run.
