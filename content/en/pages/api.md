---
title: Open API
desc: Every record of the museum as JSON, live questions about how records are connected, and an MCP server for AI assistants. Free, with no key and no account.
---

Everything in this museum can be read by a program. The API is read-only and free. There is no key, no account and no permission to ask for, and a web page of any site may call it. It is made like the open API of [islam.museum](https://islam.museum/), with the same addresses where both have the same thing.

## One record

Take the address of a page, put `/api/v1` before it and `.json` after it:

```
https://egypt.islam.museum/person/hatshepsut/
https://egypt.islam.museum/api/v1/person/hatshepsut.json
```

The answer has the names, the dates, the facts, the article if there is one, the pictures with their licences, the relations to other records, and the sources of all of it. A field without a value is left out.

## All addresses

| Address | What it gives |
|---|---|
| `/api/v1/index.json` | The front door: the classes and every other address |
| `/api/v1/<class>/<name>.json` | One record |
| `/api/v1/<class>/index.json` | The records of a class. A class of more than 2,000 records names the files that hold its list |
| `/api/v1/meta/index.json` | The day of the data and the numbers |
| `/api/v1/meta/coverage.json` | How many records have dates, a place, an article or a picture |
| `/api/v1/meta/words.json` | What the relations, the kinds and the licences mean |
| `/api/v1/graph/nodes.ndjson.gz` | Every record, one line each |
| `/api/v1/graph/edges.ndjson.gz` | Every relation, one line each |
| `/v1/graph/search?q=karnak` | Records by the start of a word in their English name |
| `/v1/graph/neighbours?id=person/hatshepsut` | What is tied to a record |
| `/v1/graph/path?from=…&to=…` | How two records are connected |
| `/v1/graph/lineage?id=person/ramesses-ii` | Who came before and after |
| `/v1/graph/provenance?id=object/rosetta-stone` | From findspot to museum |

The addresses under `/api/v1/` are files and always answer. Those under `/v1/graph/` ask a small database. It knows people, places, objects and events, but not pictures, sources and hieroglyphs. It takes 60 new questions a minute from one address, and answers with status 503 while it rests.

For programs that read descriptions: [OpenAPI](/openapi/v1.json), [the API catalogue](/.well-known/api-catalog), [llms.txt](/llms.txt). To take everything at once, [download the files](/about/data/).

## For AI assistants: MCP

An assistant that speaks the Model Context Protocol can ask the museum itself. Add this address as a remote MCP server (Streamable HTTP, no sign-in):

```
https://egypt.islam.museum/v1/graph/mcp
```

| Tool | What it does |
|---|---|
{{mcp-tools}}

The tools look up records. They write no text, and no AI runs in the museum. An assistant should quote the sources that a record names. A relation that is not there is not recorded; that does not mean that it did not exist.

## What you may do with it

Each record says it in its field `licence`. The museum's own work on a record is in the public domain under CC0 1.0. A record made from a source that asks for credit keeps that duty, and names the source. Records from OpenStreetMap are under the ODbL 1.0. The articles, and the summaries of the records that islam.museum keeps, are under CC BY-SA 4.0. Each picture has a licence and a credit line of its own. More on [Licences and credits](/about/licences/).

A picture of human remains carries a `notice`. Please show it only behind one, as this museum does.

## If something is wrong

Write to [egypt@islam.museum](mailto:egypt@islam.museum) or [report an error](/about/report/). An address that is here stays: a record that gets a new name leads on from its old one, and a change that would break a program gets a new number, `/api/v2/`.
