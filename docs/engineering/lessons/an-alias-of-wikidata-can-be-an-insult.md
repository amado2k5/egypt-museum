# An alias of Wikidata can be an insult

Summary: anyone can write an "also known as" or a description on Wikidata; read every Arabic alias that shares no word with the name before it goes on a page, and keep the guard of names in the path of every ingest tool.

On 24 December 2026 a writer reported that the description of Boulaq El-Dakrour, a quarter of Greater Cairo, was an Arabic sentence that insults it. The search that followed found obscene words, "serial killer", an accusation of murder,
a cause of death and "hates religious people" among the names of living actresses, footballers and journalists. The checks of the museum had passed: they looked for listed organisations, honorifics and broken text, not for malice. English readers could not
see it, and the search index would have found the people by these words.

What helped:

- A list of bad words finds the crude cases only. The better question is structural: which alias has nothing in common with the name? For 14,377 persons that gave 355 lines, which one reader can read in a few minutes.
- The first Arabic name can be wrong too: compare its consonants with the English label.
- The guard stands in `recordLine()` (`tools/ingest/lib/names-guard.ts`), so that no ingest tool can write a record past it. Real stage names are approved one by one in `schema/names-guard.json`.
- After every merge of records: `node tools/ingest/retidy.ts`, then read the new lines of the report.
