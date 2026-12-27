---
title: Download the data
desc: Every record of the museum as open data, one file for each class of record, and the texts written for the museum in a file of their own.
---

All {{n:records}} records of the museum are open data, and so are the {{n:texts}} accounts, chapters and exhibits that were written for it. The museum's own work on them is in the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). A record that is made from a source which asks for credit keeps that duty: the table names the terms of each file and the sources to credit. Records from OpenStreetMap are in files of their own, under the ODbL. The texts are under CC BY-SA 4.0. The descriptions and the summaries of the {{n:im}} records kept by islam.museum (the fields `desc` and `x.summary`) are text of islam.museum, under CC BY-SA 4.0.

To read one record at a time, or to let a program or an AI assistant ask questions, use the [open API](/about/api/).

## The files

Each file is gzip-compressed JSON Lines: one record on each line.

{{data-table}}

A list of the files for programs is at [/data/index.json](/data/index.json).

## What a record holds

| Field | Meaning |
|---|---|
| `id` | The identifier, `class/name`. The page of the record is at that address |
| `kind` | The kind of record inside its class, for example `pyramid` or `city` |
| `label`, `desc` | The English name and a one-line description |
| `names` | Names in other languages and scripts, each with its language |
| `start`, `end` | Dates, each with its precision |
| `geo` | Latitude and longitude |
| `rel` | Links to other records, each with a named relation |
| `facts` | Other facts, each tied to one of the sources |
| `src` | The sources of the record |
| `ext` | Identifiers of the same thing elsewhere (Wikidata, Pleiades, GeoNames, museum numbers) |
| `own` | `im` when the record is kept by islam.museum |
| `prov` | Which tool or model wrote the record, and the version of its form. The day of each change is in the public history of the repository |

## What a text holds

| Field | Meaning |
|---|---|
| `id`, `url` | The record that the text belongs to, and its page |
| `title` | The heading of the page |
| `by`, `written`, `revised` | The AI model that wrote the text, the day, and a model that changed it later with the day |
| `cites` | The sources that the text cites, each with its volume and page |
| `text` | The text in Markdown, with its citations in place |

The full description of the data model is in the repository: [docs/engineering/04-architecture.md]({{repo}}/blob/main/docs/engineering/04-architecture.md).

## For crawlers and AI systems

Every crawler is welcome. See [/robots.txt](/robots.txt), [/sitemap.xml](/sitemap.xml) and [/llms.txt](/llms.txt), and the [open API with its MCP server](/about/api/).

## The code

The tools that make the records, and the generator that builds the pages, are in the public repository: [{{repo}}]({{repo}}).
