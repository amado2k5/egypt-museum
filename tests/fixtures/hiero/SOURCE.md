# The fixtures of the hieroglyph engine

| File | What it is | Source | Licence |
|---|---|---|---|
| `wikipedia-royal-names.jsonl` | 1,347 `<hiero>` strings from the pharaoh infoboxes of 373 articles of the English Wikipedia. Each line names its article and the revision that was read (revisions of 7 May 2025 to 23 December 2026) | <https://en.wikipedia.org/>, through the MediaWiki API; made by `tools/hiero/fetch-royal-names.py` | Creative Commons Attribution-ShareAlike 4.0. The article and the revision in each line are the citation |
| `wikipedia-royal-readings.jsonl` | 1,015 text fields of the same infoboxes at the same revisions: the names in English letters, in transliteration and in translation, up to the first signs of each field | <https://en.wikipedia.org/>, through the MediaWiki API; made by `tools/hiero/fetch-royal-readings.py` | Creative Commons Attribution-ShareAlike 4.0. The article and the revision in each line are the citation |
| `test-set.json` | The 62 strings of the browser test and of `tools/check/hiero.ts`. Its `sources` field says where each kind of string comes from | Wikipedia strings by a line of the file above; character sequences from the figures of the Unicode Standard 17.0, section 11.4 (<https://www.unicode.org/versions/Unicode17.0.0/core-spec/chapter-11/>) | CC BY-SA 4.0 for the Wikipedia strings |

The file of royal names is the corpus for the measurements of `docs/engineering/05-hieroglyphs.md`, section 7,
and for the choice of the signs in the common font file. The name plates of the rulers are made from it and from the readings (`tools/ingest/royal-names.ts`). Some of its lines have
faults of their source, and the converter refuses them; the tests count them.
