Summary: after a new field goes from a tool to a page, look at one built page; tests of the two ends can pass while the reader in the middle drops the field.

The readings of the royal names went from a fetch tool through a parser into `derived/names/royal-00.jsonl`. The
parser had tests, the file held 825 readings, and the template had the words. On every page of a sample build the
name plate said "The source gives no reading of this name". The function between them, `parseRoyal` in
`site/lib/royal.ts`, builds each line from a list of fields and left out the new one. The types did not find it,
because the field is optional.

How to apply:
- Build one page that must show the field and read it, before the full run.
- Write one test that goes the whole way: from the tool's line, through the reader, to the words on the page
  (`tests/royal-readings.test.ts`).
- A sentence such as "the source gives none" needs a test that it is absent where the source gives one. A page that
  says something false about its source is worse than a page that says nothing.
