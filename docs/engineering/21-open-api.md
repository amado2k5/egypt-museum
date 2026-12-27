# 21. The open API and the MCP server

Every record of the museum can be read by a program at an address of its own, and an AI assistant can ask the museum questions. The founder asked for both on
27 December 2026: "the api should be like the islam museum api one", "make sure the ai knows it exists". The decision is D379. The guide for visitors is the page
`content/en/pages/api.md` (`/about/api/`).

## 1. The parts

| Part | File | What it does |
|---|---|---|
| Builder | `site/lib/api.ts` | Makes the answer about each record, the lists, the graph files, the front door and the API catalogue. The last step of the build before the sitemaps |
| Description | `site/lib/openapi.ts` | OpenAPI 3.1, `/openapi/v1.json`. A new address or field is written here too |
| Rules | `workers/site/src/route.js` | Which address is which (`recordAsked`, `resolve`), the pack of a record (`packOf`, `fromPack`), CORS, the `Link` header (`pageLinks`) |
| Answers | `workers/site/src/handler.js` | Takes a record out of its pack; answers preflights |
| MCP server | `workers/site/src/mcp.js` | Six tools for AI assistants |
| Live questions | `workers/graph/src/` | The graph service, [09-graph-service.md](09-graph-service.md) |
| Tests | `tests/api.test.ts`, `tests/workers/site-api.test.js`, `tests/workers/site-workerd.test.js` | The contents, the addresses, MCP, and the same in the real Workers runtime |

## 2. The addresses

The names are those of islam.museum where both have the same thing.

| Address | What | How |
|---|---|---|
| `/api/v1/<class>/<slug>.json` | One record | Out of its pack |
| `/api/v1/index.json`, `/api/v1/meta/{index,coverage,words}.json` | The front door, the numbers, the meaning of the words | Files |
| `/api/v1/<class>/index.json` | The list of a class; over 2,000 records it names shards | File |
| `/api/v1/shards/class/<class>/<nnn>.json` | A part of a long list | File |
| `/api/v1/graph/{nodes,edges}.ndjson.gz` | All records and all relations, one line each | Files |
| `/api/v1/packs/<xxx>.txt` | The packs. Not announced; their form may change | Files |
| `/v1/graph/…` | Live questions, the same as `/api/graph/…` | Graph Worker |
| `/v1/graph/mcp` | MCP server | Site Worker |
| `/openapi/v1.json`, `/.well-known/api-catalog` | Descriptions (OpenAPI 3.1; RFC 9727) | Files |

A folder (`/api/v1/`, `/api/v1/person/`) redirects to its `index.json`. A former id redirects to the record of today by the same table as the pages. `/openapi.json` and
`/developers/` lead to the right place.

## 3. Why packs, and not a file for each record

islam.museum has one file for each record. Here that would be 159,039 more files: a build and a deploy of twice the length, and about 159,000 more writes to R2 whenever the
form of the answer changes. So the records lie in 4,096 packs. The pack of a record follows from its id (FNV-1a, folded, 12 bits). A pack is text: a line end, then for each record
its id, a tab, its JSON and a line end. The Worker finds the record with one text search and parses nothing.

On 27 December 2026: 344 MB in 4,096 packs, 84 KB on average and 226 KB at most; 107 other files. One request is one read of the bucket. The ETag is that of the pack, so a neighbour's change makes a
copy look old; that costs one more download and is never wrong. `tests/workers/site-api.test.js` holds two pack names by hand: whoever changes `packOf` must deploy
the Worker and the packs together, and between the two steps records are not found.

## 4. What an answer holds, and what it leaves out

- All fields of the record, some under a plainer name (`ext` is `identifiers`, `src` is `sources`), the fields of `x` under `data`, and the article with its citations.
- Relations in both directions. Those that the record itself holds are complete. Of each relation that points at it the 100 most important are listed (`INBOUND_MAX`), and
  `connection_counts` has the totals: a chapter has tens of thousands. The edge file has all.
- `licence`: the terms of the data by the rule of the data files (D52), whom to credit, and the terms of the summary and the article where they differ.
- **Pictures obey the rules of the pages.** A picture with `prophet-depiction` gets no file address, a person with `no-depiction` has no pictures, and human remains carry a
  `notice`. `tests/api.test.ts` proves it on every such record.
- A new field in the records stops the build until `site/lib/api.ts` has a rule for it. Otherwise it would be lost without a word, or published without a thought.

Nothing is in the API that was not public before in the pages and in `/data/`.

## 5. The MCP server

Model Context Protocol over Streamable HTTP, with no session and no stream: one POST, one JSON answer. Versions 2025-11-25, 2025-06-18 and 2025-03-26. No sign-in. The tools are `find_entity`,
`get_record`, `get_entity_neighborhood`, `find_historical_connection`, `trace_succession` and `trace_provenance`. Those that ask the same as a tool of islam.museum have its name.

- `get_record` reads the pack, so it answers while the graph database rests. The others ask the graph service through the binding, with the headers of the request, so that its limit of 60 questions a
  minute counts for each address.
- An error that the assistant can act on is a tool result with `isError`; a broken message is a JSON-RPC error. A message has at most 32 KB, a batch at most 10.
- No model runs here ("no AI at runtime"): a tool looks up what is already recorded. Nothing is kept or logged.
- The address is not free to choose. Cloudflare puts a small script on every page of the zone (`/.webmcp/bridge.js`) that offers `/v1/graph/mcp` of the same host to an assistant in the browser.

## 6. How AI and crawlers learn of it

The footer of every page ("Open API", "MCP server for AI"); the `<head>` of every page (`api-catalog`, `service-desc`, `service-doc`, a `mcp-server` meta tag, and on a record's page
`rel="alternate"` to its JSON); the `Link` header of every page; `llms.txt`; comments in `robots.txt`; `/.well-known/api-catalog`. The check `sitemaps` fails when one of the files stops naming it, and the
check after a deploy asks the live host for a record, the catalogue, the header and the tools.

The meta tag `mcp-server` is no standard; there was none for a page on that day. The rest are registered link relations.

## 7. Stability

An address stays. A field may be added. A change that would break a program gets `/api/v2/`.

## 8. What another museum can take over

`site/lib/api.ts`, `site/lib/openapi.ts`, `mcp.js` and the parts of `route.js` and `handler.js` between the words "open API". To change: the name and the texts in `mcp.js` and `api.md`, the
example record (`person/hatshepsut`), and `API_CLASSES`.

## 9. What was verified, and what was not

Verified on 27 December 2026: all 159,039 records read back out of their packs; the addresses in the local server; the API and MCP in the real Workers runtime on this machine, with a stand-in for the
database. Verified on the live site on the same day: the API, the six tools, and a real assistant. Claude (the command-line tool, with `https://egypt.islam.museum/v1/graph/mcp` as its only server) called `find_entity`, `get_record` and `find_historical_connection` and answered
from what they returned. Not verified: ChatGPT and other assistants.
