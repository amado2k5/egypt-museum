Summary: the first run of the ingest tools must be in the order base → places → islam-museum → wikidata → objects, because the first tool to ask gets the plain slug.

The id registry is rebuilt from `data/` at the start of each tool, without that tool's own shards. On 24 December
2026 the Wikidata tool ran before the islam.museum tool, so islam.museum's records would have lost their own ids
to Wikidata's (`person/x` taken, `person/x-im` given). The data was not yet committed, so it was deleted and made
again in the right order.

How to apply:
- To rebuild `data/` from nothing, run the tools in the order of the table in `04-architecture.md`, section 5.
- After the first run, a re-run of one tool keeps every id, in any order.
- Never delete `data/` once the site is live: an id that changes breaks an address.
