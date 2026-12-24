Summary: when a check fails on harvested data, fix the ingest (clean the string, drop the record), never the check.

The first run of the encoding and schema checks on the Wikidata records found 3 lines with unbalanced
bidirectional controls and 13 labels with double or no-break spaces. They came from the source. The fix was one
function, `tidy`, applied to every string where records are written (`tools/ingest/lib/jsonl.ts`), with a unit
test. The checks stayed as they were.

How to apply:
- Harvested text is never trusted to be clean. New ingest tools write records only through `writeShards`.
- A check failure on data is a defect report about the ingest tool that wrote it.
