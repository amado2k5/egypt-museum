# A safeguard that is derived from data needs a check of its own

Summary: a mark that protects something (no depiction, human remains) is read before any rule drops a statement, and is checked from words that the mark does not come from.

Two records of prophets lost the flag `no-depiction`. The flag was read from a statement of Wikidata ("occupation: prophet of
Islam"); a later rule left that statement out, and the flag went with it. No picture was shown, but the next run of the picture
tools could have attached one.

- When a rule drops a statement, ask what else is read from it. A mark that protects something must be read before the dropping.
- A safeguard is checked from the other side too: `unflaggedProphet()` in `tools/check/records.ts` looks at the words of the
  record, not at the statement that gives the flag. The two do not fail together.
