Summary: a PDF that has a text layer can still have a bad text; score the layer, read a page, and compare it with a Vision reading before the text goes into the index.

- **What happened.** `tools/library/modern-text.py` copied the text layer of every document that had one. The first
  build of 24 December 2026 so took an Arabic constitution with the words of each line in reverse order, an
  armistice agreement with nearly a quarter of its words unknown to a word list, and resolutions with dates such as "2-1 Jui~ 1975".
  No test failed, because every page had text.
- **What found it.** The share of the words that an English word list knows, for each document, lowest first. Most
  documents had 0.90 or more. A page in two languages also scores low (0.70) without an error, so read it before you
  decide.
- **What to compare.** Known words, full dates and numbers of the two readings, page by page. Vision is not always
  better: in two-column pages it dropped whole paragraphs of a collection of resolutions, so the layer stayed there.
- **What to do.** Set `"layer": false` for the document in `tools/library/modern-documents.json` and read it again.
  Where both readings are poor, write a warning in `reading`.
- **Not a reason to touch the safety list.** Vision read a stamp as the name of a listed organisation. The fix went
  into the reading of the stamp (`cia_stamp`), not into `tools/safety/blocked.ts`.
- **Read a page of the Vision text beside its picture too.** All words can be there in a wrong order. The rule for
  columns took the short last lines of an Arabic law for a second column and tore the sentences apart. A count of
  words does not see this; one look at one page did (`reading_order` in `tools/library/ocr-vision.py`).
