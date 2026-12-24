# 16 · The Connections explorer

Status: built in Set 10. The page is `/connections/`. It is the one page of the museum that asks the graph
service (`09-graph-service.md`). Decisions: D112 to D114.

## 1. What the page is for

A record page lists what its record is linked to. It cannot answer two questions:

- **Everything around one record at once**, with the chains of parents, of children and of "what came before".
- **How two records are connected**: the shortest way from one to the other, step by step.

The graph service answers both. The explorer is a form with two boxes and the answer below it. With one record
it shows that record and its links. With two records it shows the way between them.

## 2. The address is the state

| Address | The page shows |
|---|---|
| `/connections/` | The form, twelve records to start with, six pairs, and what the page does |
| `/connections/?id=person/hatshepsut` | Hatshepsut and everything she is linked to |
| `/connections/?id=person/hatshepsut&to=person/cleopatra` | The shortest way from Hatshepsut to Cleopatra |

The script reads the address, asks, and writes the answer. Sending the form goes to a new address
(`location.assign`), so the back button, a bookmark and a shared link all work, and nothing is kept in the
browser. An id that does not have the form of a record id is refused before any question is asked.

Every record page of a class that the graph holds has the link "See all its connections" at the end of its
Connections section (`exploreLink` in `site/templates/connections.ts`). Sources, pictures, signs and stories
are not in the graph (`NOT_LOADED` in `tools/graph/project.ts`), so their pages have no such link.

## 3. What the script asks

All questions go to `/api/graph/…` on the museum's own origin. No other host is asked, and nothing about the
visitor is sent.

| View | Questions |
|---|---|
| Any | `health`: how many records and links the graph holds, and the day of the last sync |
| A box of the form | `search?q=`: the suggestions under the box, 180 ms after the last key |
| One record | `neighbours?id=&limit=24`, `lineage?id=&dir=both`, and for an object `provenance?id=` |
| Two records | `path?from=&to=` |

`tests/connections.test.js` holds the script to the Worker: it asks only endpoints that the Worker has, it uses
every one of them, its pattern for an id is the Worker's pattern, and the lineage types it names are the
Worker's. The same test holds the script to the page: every word that the script reads is in the page.

## 4. What the visitor sees

**One record.** The name, the kind and the years, and a link to the page of the record. Then:

- a drawing on screens wider than 40em: the record in the middle and up to 16 linked records around it, one of
  each group in turn, so that every kind of link is seen. The drawing is for the eye only (`aria-hidden`, its
  links are out of the tab order); the lists below say the same in text;
- the groups, each named by the predicate in words ("Commissioned by", "Found at"), with a count. Two predicates
  with the same words make one group. A group shows 24 records at most and then says how many there are;
- the lines: what came before and after, parents and children, by the number of steps;
- for an object: where it was found and where it is now, with the place inside its governorate.

**Two records.** The way as a list of steps, each a record and the link to the next in words. When several
shortest ways go through the same records, the page shows them as one and joins the statements. When the way
exists only through a chapter, a reach or a museum, the page says that this is a weak link (section 5).

**The words of the page** come from `site/strings/en.json` (keys `cx.*`). The build writes them into the page
(`data-strings`), with the words of each predicate in both directions (`data-predicates`) and the names of the
kinds (`data-kinds`). The script holds no English text.

## 5. A way that means something

A shortest way is only worth showing when each step is a statement of history. Three kinds of link tie
thousands of records together without saying anything about any two of them:

- the chapter of a record (`in_period`) and its reach of the River (`on_reach`);
- the museum or library that keeps an object (`held_by`): the Metropolitan Museum keeps 13,811 objects of this
  museum (counted on 24 December 2026), and they are not linked by that.

The Worker therefore searches three times at most (`workers/graph/src/statements.js`, `handlers.js`):

1. `PATH_DIRECT`: every predicate except the three above. The answer says `"via":"direct"`.
2. `PATH_HOLDER`: as the first, with `held_by`. It is used in place of the first only when the question names
   a museum or a library, because then the visitor asks about the keeping itself.
3. `PATH_ANY`: every predicate. It is used only when the search before it found nothing. The answer says
   `"via":"shared"`, and the page prints the weak-link note.

## 6. When there is no script, and when the service is away

- **No script.** The form is hidden until the script shows it, so a visitor never sees a form that does nothing.
  The page keeps its text, the twelve records and the six pairs. A `<noscript>` note says that the page of each
  record lists the same connections, and each link of the lists leads to such a page.
- **The service is away** (the Worker answers 503, the request fails, or the site has no service behind it):
  the page says so in the status line and points to the pages of the records. Nothing else on the site depends
  on the service.
- **Too many questions** (429): the page asks the visitor to wait a moment. **No such record** (404 from the
  service): the page names the id.

The status line is a live region (`role="status"`), so a screen reader hears "Asking the graph service", then
the result or the reason.

## 7. Work on this page without the database

`tools/dev/graph-local.mjs` is a graph service on this machine. It runs the real Worker code over the stand-in
database of the tests (`tests/graph-fake.ts`), loaded by the real sync with the most important records of
`data/`:

```
node tools/dev/graph-local.mjs                      # 25,000 records, port 8787; about one minute to load
node tools/dev/serve.mjs --dist dist --graph http://127.0.0.1:8787
```

The stand-in is slow where the database is fast: a path question takes 9 to 14 seconds on it. That is the
stand-in, not the Worker. It is a tool for the look and the words of the page, not for timing.

## 8. Checks

- `tests/connections.test.js` (section 3) and `tests/graph-worker.test.js` (the three path statements; "a museum
  that keeps two objects does not tie them together, but a question about the museum finds its objects").
- The browser check (`tools/check/browser.ts`) measures `/connections/` and `/connections/?id=person/hatshepsut`
  in every size, with and without scripts. Its server answers 503 for the service, so the second page is
  measured in the state "the service is away". The script sets `data-ready` on `#cx` when the view is written
  or the reason is said; the check waits for it.

## 9. Not done

- The page was looked at with the stand-in service, never with the real database: the graph Worker is not
  deployed yet. The first deploy must be followed by a look at both views on the live site.
- The drawing shows 16 records at most and has no zoom. A larger drawing was set aside (D113).
- A way of more than 6 steps is not searched (the Worker's limit).
