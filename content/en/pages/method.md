---
title: How it was made
desc: AI agents built this museum from open, cited sources. This page says how the work was done, how it is checked, and where it can be wrong.
---

## AI agents built this museum

This museum was designed, written and built by AI agents: Claude, a family of AI models made by Anthropic. Two models did the work: Claude Fable 5.2, and then Claude Opus 5.6. The agents worked for the founder of islam.museum in December 2026. The founder set the scope and the rules, gave the agents the material that had been gathered for the museum, and starts every deploy. The agents designed the museum, wrote the code and the text, and built the pages.

No AI runs when you visit. The museum is a set of pages that were built ahead of time. Nothing you do here calls an AI model.

## Where the facts come from

1. **Harvest.** Before the build, material was gathered from open collections, datasets, libraries and archives. Each file that was kept is recorded with its source, its address, its licence and a checksum.
2. **Records.** Tools read that material and write the records of the museum: people, places, monuments, objects, events, works. A tool copies facts; it does not invent them. Each record names its source, and each record carries a note of which tool made it. The day of every change is in the public history of the [repository]({{repo}}/commits/main).
3. **Text.** Where a page has a longer account, an AI agent wrote it from the sources listed on that page, in the museum's own words. The line under the account names the model that wrote it, the day, and any model that changed it later. The page lists those sources under "Sources". Where there is no account yet, the page shows only the facts of the record.
4. **Records kept by islam.museum.** Records about the Islamic era that islam.museum already holds are copied from it. The museum corrects a few words, dates and links in its copy where it found a reason, and lists each correction with the reason in the open file [schema/record-fixes.json]({{repo}}/blob/main/schema/record-fixes.json). Each copy is marked "Kept by islam.museum" and links back to its page there.

## How the work is checked

Checks run on every change to the museum, before the change is accepted. They test, among other things, that every record names a source, that every identifier is unique, that every licence is one the museum may use, that text in mixed scripts is well formed, and that the content rules are kept. The checks are in the public repository, in the folder [tools/check]({{repo}}/tree/main/tools/check). A check is never weakened to make a change pass.

The accounts of the chapters have two more checks. For each citation of a scanned book, a program looks on the cited page for the names, years or key words of the sentence. It cannot judge what the page means. So a second AI agent, which did not write the text, then reads a sample of the sentences of each chapter beside the cited pages, and what it finds wrong is repaired before the chapter is published. No human historian has reviewed the accounts.

## Where it can be wrong

- A source can be wrong, and sources disagree. The museum reports what its source says and names it.
- A tool can misread a source, and an AI agent can make a mistake when it writes. This is why the sources are on every page.
- Dates in early history are estimates: no year before 664 BCE is exact. Where Wikidata gives a bare year for a king, a building or a battle of that time, the page says "about". The dates of objects stay as their museums give them. For the chapters of ancient Egypt, the page of the chapter names the chronology that the museum follows.
- Dates in the Islamic calendar that are worked out from a Gregorian year are approximate, and are marked as worked out.

Treat every page as a start, with its sources, and not as the last word. If you find an error, please [report it](/about/report/).

## The rules the agents follow

The [sources policy](/about/sources/) gives the rules for sources, pictures and contested subjects. The engineering documents, with each decision and its reasons, are public in the repository: [docs/engineering]({{repo}}/tree/main/docs/engineering).
