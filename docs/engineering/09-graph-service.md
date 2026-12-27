# 09. The graph service

The records in git are the graph of the museum. The graph service is a read copy of that graph in a Neo4j
database, and a small Worker that answers six fixed questions about it. The "Connections" explorer is the only
part of the site that calls it. Every page of the museum is complete without it.

This document says what is loaded, what is left out, how the sync works, what the Worker answers, and what the
founder does to start it, to keep it, and to repair it. The plan that it implements is
[04-architecture.md](04-architecture.md), section 7e.

No agent deploys the Worker and no agent starts the sync. The founder starts both.

## 1. The parts

| Part | File | What it does |
|---|---|---|
| Projection | `tools/graph/project.ts` | Turns the records of `data/` into nodes and relationships. Pure, sorted, no clock |
| Constraints | `tools/graph/schema.cypher` | Two constraints and two indexes. The sync applies them first |
| Client | `tools/graph/neo4j.ts` | One POST to Neo4j's HTTP Query API, with a time limit and three retries |
| Sync | `tools/graph/sync.ts` | Reads the stored hashes, writes only the difference, keeps the guards |
| Workflow | `.github/workflows/neo4j-sync.yml` | Runs the sync: by hand as a dry run, every Monday for real |
| Check and heartbeat | `tools/graph/instance.mjs`, `.github/workflows/neo4j-check.yml`, `neo4j-awake.yml` | Asks the instance how it is (by hand, reads only); writes the heartbeat once a day |
| Worker | `workers/graph/src/` | Answers the six questions. Reads only, except for the heartbeat |
| Worker configuration | `workers/graph/wrangler.production.toml`, `wrangler.uat.toml` | Two Workers, no route |
| Tests | `tests/graph-*.test.ts`, `tests/graph-*.test.js` | Run by `npm test`, with a stand-in for the database |

The database is the AuraDB Free instance `egypt-islam-museum` (Neo4j 2026.11). Its four connection values are
the GitHub Actions secrets `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD` and `NEO4J_DATABASE`. They are in no
file. An Aura database is named after its instance, so the database name is always read from its secret and
never guessed. `NEO4J_URI` has the form `neo4j+s://<host>`; the Query API of the same instance is
`https://<host>/db/<database>/query/v2`.

## 2. What is loaded

One record is one node. One edge of a record (`rel`) is one relationship.

**A node** has the label `Record` and the label of its class (`Person`, `Monument`, `Place`, and so on). Its
properties are:

| Property | From the record | Note |
|---|---|---|
| `id` | `id` | Unique: a constraint |
| `cls` | the part of `id` before the slash | |
| `kind` | `kind` | |
| `label` | `label` | The English label |
| `key` | `label`, folded | Lower case, no diacritics, signs as single spaces. The search reads it. Indexed |
| `imp` | `imp` | 1, 2 or 3. A record without one gets 3 |
| `start`, `end` | `start.y`, `end.y` | Years as whole numbers |
| `lat`, `lon` | `geo` | |
| `own` | `own` | `im` for a record that islam.museum keeps |
| `h` | computed | The first 12 hexadecimal digits of a SHA-256 hash of the properties above |

A property that the record does not have is absent from the node.

**A relationship** has the predicate in capitals as its type (`located_in` becomes `LOCATED_IN`). Its properties
are `from`, `to` and `role`, when the edge has these qualifiers, and `h`, a hash of the type, the two ends and the
qualifiers. Two edges with the same predicate between the same two records, with different years, are two
relationships: a person who held one office in two terms has both. An edge that is written twice in exactly the
same way is loaded once.

**Two bookkeeping nodes** have the label `Meta`. `(:Meta {id: 'sync'})` holds the stamp of this museum, the
commit, the revision of the projection, the time, and the counts; while a sync writes, also `loading`, the revision that is on its way. `(:Meta {id: 'heartbeat'})` holds the time of
the last heartbeat. They count against the node limit: two nodes.

The revision (`rev`) is a hash of every node hash and every relationship. It reads no clock. A sync that changes
nothing leaves the revision as it was.

### The projection of the records on 24 December 2026

Command: `node tools/graph/project.ts`. (On 23 December, commit `ffa3439`, before the places and most objects came
in, it was 21,811 nodes and 38,437 relationships.)

| | Count | Share of the Free limit |
|---|---:|---:|
| Records read | 157,869 | |
| Nodes | 123,084 | 61.5% of 200,000 |
| Relationships | 341,174 | 85.3% of 400,000 |

Nodes by class: object 84,709; place 17,014; person 14,132; work 2,404; monument 2,359; group 785; event 615; topic
466; holder 273; deity 167; state 119; period 30; reach 11.

The relationship types with the most relationships: `HELD_BY` 84,570; `IN_PERIOD` 74,417; `FOUND_AT` 56,109;
`UNDER_STATE` 24,621; `LOCATED_IN` 20,498; `ON_REACH` 17,109; `MADE_OF` 11,665; `IN_REIGN_OF` 7,290; `BORN_IN` 6,789.
The command prints all of them.

Left out on that day: 34,785 records of the classes that are not loaded (`media` 31,433, `source` 2,280, `sign` 1,072).
Nothing was over a limit. The relationships are the ones to watch: 38,826 more reach the limit of 380,000.

**The Worker and the graph go out together.** Three types of relationship are newer than the first Worker: `EXAMPLE_OF`, `MADE_OF` and
`NOTABLE_WORK`. An older Worker has no words for them, so a deploy follows a sync that brings a new type.

## 3. What is left out, and why

**Three classes are never loaded: `media`, `sign` and `source`.** A picture, a hieroglyph and a book are not
part of the questions that the service answers, and together they would fill the database. An edge to a record
of these classes is left out with it.

**Most fields of a record are not loaded**: names in other languages, the description, facts, sources,
provenance of the data. The page of the record has them. The graph holds only what a path, a chain or a
neighbour list needs to show a card and a link.

**The Free-tier plan.** AuraDB Free holds 200,000 nodes and 400,000 relationships. The projection stops at
180,000 nodes and 380,000 relationships, so that the database never fills. When the records are more than that,
the projection loads nodes in this order and stops at the limit:

1. importance 1 and 2, of any loaded class;
2. people, monuments, states, events, works, topics and deities, and then the small classes that the plan does
   not name (periods, reaches, holders, groups, stories);
3. objects that have a findspot or a named owner (a `found_at` or a `held_by` edge);
4. cities and districts: places of the kinds governorate, region, nome, district, city, ancient-city and town,
   and any place that a `found_at` or `made_in` edge names;
5. the remaining objects;
6. villages: every other place.

Inside a step, importance 1 comes before 2 and 2 before 3, and then the id decides. The same records always give
the same cut.

A relationship is loaded only when both of its ends are loaded. Relationships are then loaded in this order
until the limit: rule and succession (`ruler_of`, `successor_of`, `follows`, `in_reign_of`, `under_state`,
`capital_of`, `held_office`); family (`child_of`, `spouse_of`, `sibling_of`, `relative_of`); found at and held by
(`found_at`, `held_by`, `made_in`, `excavated_by`); built and commissioned (`built`, `commissioned`,
`commissioned_by`, `designed_by`, `founded_by`, `founder_of`, `patron_of`, `dedicated_to`); located in
(`located_in`, `part_of`); then every other predicate in the order of `schema/predicates.json`; and last
`on_reach` and `in_period`. The last two give a record its reach and its chapter. Thousands of records share one
chapter, so these edges are the first to go.

The projection prints what it left out: by class for the node limit, by type for the relationship limit. To see
the cut at work on today's records:

```
node tools/graph/project.ts --max-nodes 5000 --max-rels 3000
```

On 23 December 2026 this left out 16,811 records over the node limit (15,445 of them in step 2), 1,193 edges
with an end that was not loaded, and 5,792 edges over the relationship limit.

## 4. The sync

`node tools/graph/sync.ts` makes the database agree with the projection.

1. It builds the projection. It checks the first guards (below) before it opens a connection.
2. It checks that the database is this museum's (below).
3. It reads the `id` and the hash of every stored node, and the type, the ends and the hash of every stored
   relationship, 5,000 nodes a page.
4. It compares. A node is new, changed (another hash), the same, or to remove. A relationship is to add, the
   same, or to remove. A relationship whose qualifiers changed is one removal and one addition.
5. It writes only the difference, 2,000 rows a statement, with `UNWIND $rows` and parameters: first the
   constraints and indexes, then the removals, then the nodes, then the relationships, then the `Meta` node.
6. It counts the database again and prints the result.

A second run on the same commit writes no node and no relationship. A run that stops half way leaves some rows
with their old hash; the next run finishes the work. Every request has a time limit of 120 seconds and is tried
again three times (after 1, 2 and 4 seconds) when the network fails, when the server answers 429 or 5xx, or when
Neo4j reports a transient error. A refused login or an error in a statement is not tried again.

No message of the sync holds the password, the user name, the host or the `Authorization` header. When Neo4j
reports an error, the sync prints the code and the message with every connection value replaced by `<hidden>`.

### The guards

| Guard | The sync refuses when | To go on |
|---|---|---|
| Small projection | the projection has fewer nodes than `--min-nodes` (the workflow passes 15,000). A checkout that is not whole would empty the database | Find why records are missing |
| Above the limits | the projection is above 200,000 nodes or 400,000 relationships. This cannot occur with the default limits | Lower `--max-nodes`, `--max-rels` |
| Stamp | the database has a sync record with another stamp than `egypt-museum`. The secrets point to another museum's instance | Correct the secrets |
| Foreign nodes | the database holds nodes that are neither `Record` nor `Meta` | Correct the secrets, or empty the instance |
| Lost relationships | the run takes away more than 2 % of the stored relationships, or more than 5,000, beyond those that go with their nodes or only change | Look at the build; when it is right, start again with `allow_large_delete` |
| Large delete | the plan removes more than 2% of the stored nodes, or more than 500 | Run with `--allow-large-delete`, after you know why |

A refused run writes nothing, not the constraints either, and ends with exit code 1. `--dry-run` reads the
database, prints the plan and writes nothing; it reports the same refusals. `--dry-run --offline` needs no
credentials and no network: it prints the plan against an empty database.

The delete guard counts nodes, not relationships.

**The first load is a person's decision.** The scheduled run passes `--no-first-load`. When it finds a database
that no sync has filled (no sync record), it writes nothing, says "skipped" in its summary, and ends with exit
code 0: nothing is wrong, the run only has nothing to keep current yet. So the workflow can be on `main` before
the first sync, and the Monday run fills nothing on its own.

## 5. How to run a dry run

On your own computer, with no credentials:

```
node tools/graph/project.ts                       # what would be loaded, and what is left out
node tools/graph/sync.ts --dry-run --offline      # the plan against an empty database
```

Against the real database, from GitHub: open **Actions**, choose **Neo4j sync**, press **Run workflow**, leave
the box "Dry run" set, and run. The job reads the database and writes nothing. Its summary shows a table of
counts: in the projection, stored, new, changed, to remove.

## 6. How the founder starts the first sync

1. Run the workflow **Neo4j connection check**. It must print "Connected" and the number of nodes in the
   database. For a first sync that number must be 0 (1 when the daily heartbeat has run before). If it is not, the instance holds something else: see
   section 9.
2. Run **Neo4j sync** as a dry run (section 5). Read the summary: "Stored before the run" is 0, and "New" is the
   size of the projection.
3. Run **Neo4j sync** again on the branch `main` with the box "Dry run" cleared. The job writes. On a local
   Neo4j of the same version a first load of 21,811 nodes and 38,437 relationships took 79 statements and
   under two minutes. Today's graph is about seven times as large, and the time on Aura was not measured. The job
   has a limit of 30 minutes. If it stops there, start it again: it writes only what is still missing.
4. Run **Neo4j sync** once more as a dry run. The plan must be all zeros.
5. Deploy: the deploy workflows bring the graph Worker and then the site Worker (section 8). Open
   `/api/graph/health`: the status is `ok`. A Worker that is live already needs no new deploy after a sync.

[06-hosting-and-deploy.md](06-hosting-and-deploy.md), section 10, has these steps in the order of the whole first deploy.

After that, the workflow runs every Monday at 05:17 UTC and writes what changed. The scheduled run never does
a first load (it skips an empty database) and never passes `--allow-large-delete`. Every run is on `main`,
the dry run too: this workflow does not hand the secrets of the database to the code of another branch. On a branch, read the plan on
your own computer: `node tools/graph/sync.ts --dry-run --offline`.

## 7. The Worker

The Worker has no address of its own. The site Worker passes `/api/graph/…` to it through a service binding
named `GRAPH`. The same endpoints also answer without the prefix (`/search` and `/api/graph/search`).

Every endpoint is a GET that returns JSON. No endpoint accepts Cypher. Every statement is a constant in
`workers/graph/src/statements.js`; what a visitor sends is checked in `params.js` and reaches a statement only
as a parameter. A record id must match `^[a-z]+/[a-z0-9-]{1,96}$`. A number outside its range is moved to the
nearest end of the range. A question that fails its check is a 400 answer that names the parameter, and it
never reaches the database.

Every answer to a question holds `endpoint`, `query` (the question in its fixed form), `graph` (the revision,
the commit and the time of the last sync) and `licence`. A record is shown as a card: `id`, `cls`, `kind`,
`label`, `imp`, and `start`, `end`, `lat`, `lon`, `own` when the record has them.

The examples below are real answers for the records of 23 December 2026, from a local Neo4j. Long lists are
cut with `…`.

### health

`GET /api/graph/health`: how full the database is, what was synced, the last heartbeat. It works on an empty
database (status `not-synced`).

```json
{"endpoint":"health","status":"ok","environment":"production",
 "counts":{"nodes":21812,"relationships":38437},
 "limits":{"nodes":200000,"relationships":400000,"nodes_used_percent":10.9,"relationships_used_percent":9.6},
 "graph":{"rev":"1d0193968f8596b4","commit":"ffa3439d51cb5e4509e53abd532ed78c91f4f26b","synced":"2026-12-24T03:36:03.199Z","records":21811,"edges":38437},
 "heartbeat":{"schedule":"daily"}}
```

### search

`GET /api/graph/search?q=hatshepsut`: records whose label, or a word of it, starts with the text. Case and
diacritics do not matter (`Ḥatshep` finds Hatshepsut). At least 2 letters or digits; at most 20 results. An exact
match comes first, then a label that starts with the text, then the more important record.

```json
{"endpoint":"search","query":{"q":"hatshepsut"},"graph":{…},
 "results":[
  {"id":"person/hatshepsut","cls":"person","kind":"person","label":"Hatshepsut","imp":1,"start":-1507,"end":-1458},
  {"id":"person/merytre-hatshepsut","cls":"person","kind":"person","label":"Merytre-Hatshepsut","imp":2,"start":-1500,"end":-1425},
  {"id":"monument/mortuary-temple-of-hatshepsut","cls":"monument","kind":"temple","label":"mortuary temple of Hatshepsut","imp":2,"lat":25.73806,"lon":32.60694},
  …],
 "counts":{"results":…},"licence":"https://egypt.islam.museum/about/licences/"}
```

### neighbours

`GET /api/graph/neighbours?id=person/hatshepsut&limit=10`: the edges of one record, grouped by predicate and
direction (`out`: the record names the other; `in`: the other names the record). Each group has its total and
its first `limit` records, the more important first. `limit` is 1 to 100; without it, 25.

```json
{"endpoint":"neighbours","query":{"id":"person/hatshepsut","limit":10},"graph":{…},
 "record":{"id":"person/hatshepsut","cls":"person","kind":"person","label":"Hatshepsut","imp":1,"start":-1507,"end":-1458},
 "groups":[
  {"predicate":"child_of","dir":"out","total":2,"items":[
    {"id":"person/thutmose-i","cls":"person","kind":"person","label":"Thutmose I","imp":1,"start":-1600,"end":-1493,"role":"father"},
    {"id":"person/ahmose","cls":"person","kind":"person","label":"Ahmose","imp":2,"start":-1505,"end":-1493,"role":"mother"}]},
  {"predicate":"held_office","dir":"out","total":1,"items":[
    {"id":"topic/gods-wife-of-amun","cls":"topic","kind":"title","label":"God's Wife of Amun","imp":2}]},
  …],
 "counts":{…},"licence":"https://egypt.islam.museum/about/licences/"}
```

### path

`GET /api/graph/path?from=person/hatshepsut&to=person/thutmose-iii`: how two records are connected: the
shortest paths, at most 6 steps long, at most 3 of them.

The search first uses every predicate except `in_period`, `on_reach` and `held_by` (`"via":"direct"`). When the
question names a museum or a library, `held_by` stays in, because the keeping is then what the visitor asks
about (statement `PATH_HOLDER`). Only when that finds nothing does the search also go through chapters, reaches
and museums (`"via":"shared"`): two records that share only a chapter, or two objects that one museum keeps,
are connected, but weakly, and the answer says so. The reasons are in `16-connections.md`, section 5. A step names the edge as git writes it (`a` to `b`);
`forward` says whether the path walks it from `a` to `b`. When two records name each other (each is the sibling
of the other), the two paths say the same thing and the answer holds one of them. When there is no path,
`found` is `false`.

```json
{"endpoint":"path","query":{"from":"person/hatshepsut","to":"person/thutmose-iii"},"graph":{…},
 "from":{"id":"person/hatshepsut",…},"to":{"id":"person/thutmose-iii",…},
 "found":true,"via":"direct","length":2,
 "paths":[
  {"length":2,"nodes":[{"id":"person/hatshepsut",…},{"id":"person/neferure",…},{"id":"person/thutmose-iii",…}],
   "steps":[{"predicate":"child_of","a":"person/neferure","b":"person/hatshepsut","forward":false,…},
            {"predicate":"sibling_of",…}]},
  …,
  {"length":2,"nodes":[{"id":"person/hatshepsut",…},{"id":"person/thutmose-ii",…},{"id":"person/thutmose-iii",…}],
   "steps":[{"predicate":"sibling_of",…},
            {"predicate":"child_of","a":"person/thutmose-iii","b":"person/thutmose-ii","forward":false,"role":"father"}]}],
 "limits":{"steps":6,"paths":3},"licence":"https://egypt.islam.museum/about/licences/"}
```

### lineage

`GET /api/graph/lineage?id=person/ramesses-ii&dir=back`: the chains of one record along `successor_of`,
`follows` and `child_of`, at most 40 steps, one chain for each predicate. `dir` is `back` (to the predecessor,
to what came before, to the parents), `forward` (to the successors and the children) or `both`; without it,
`both`. Each record has its `depth`: the number of steps from the record that was asked for. `edges` holds the
edges between the records of the answer, so that a page can draw the tree. One chain holds at most 200 records;
`truncated` says when it was cut.

```json
{"endpoint":"lineage","query":{"id":"person/ramesses-ii","dir":"back"},"graph":{…},
 "record":{"id":"person/ramesses-ii","cls":"person","kind":"person","label":"Ramesses II","imp":1,"start":-1303,"end":-1213},
 "dir":"back",
 "back":[
  {"predicate":"follows","nodes":[{"id":"person/seti-i",…,"label":"Seti I",…,"depth":1}],"truncated":false},
  {"predicate":"child_of","nodes":[
    {"id":"person/seti-i",…,"depth":1},{"id":"person/tuya",…,"depth":1},
    {"id":"person/ramesses-i",…,"depth":2},{"id":"person/sitre",…,"depth":2},{"id":"person/seti",…,"depth":3}],"truncated":false}],
 "edges":[{"predicate":"child_of","a":"person/ramesses-i","b":"person/seti","role":"father"},…],
 "limits":{"steps":40,"nodes":200},"licence":"https://egypt.islam.museum/about/licences/"}
```

### provenance

`GET /api/graph/provenance?id=object/rosetta-stone`: where an object was found (`found_at`), where it was made
(`made_in`), who holds it (`held_by`) and where it is (`located_in`). For each of these, `chain` is the way
upward through the places and monuments that contain it (`located_in` and `part_of`, at most 8 steps). The
endpoint accepts any record id; a record with none of the four edges gets an empty list.

```json
{"endpoint":"provenance","query":{"id":"object/rosetta-stone"},"graph":{…},
 "record":{"id":"object/rosetta-stone","cls":"object","kind":"stela","label":"Rosetta Stone","imp":1,"start":-196},
 "links":[
  {"predicate":"found_at",
   "target":{"id":"monument/fort-julien","cls":"monument","kind":"fortress","label":"Fort Julien","imp":2,"start":1470,"lat":31.43972,"lon":30.38944},
   "chain":[]}],
 "counts":{"links":1},"licence":"https://egypt.islam.museum/about/licences/"}
```

The chain is empty here because the record of Fort Julien has no `located_in` edge yet.

### Other answers

| Status | When | Body |
|---:|---|---|
| 400 | A parameter is missing or fails its check | `{"error":{"status":400,"message":…,"param":"id"}}` |
| 403 | A page of another origin asks, when `ALLOWED_ORIGINS` is a list | A fixed text |
| 404 | No such endpoint, or no record with that id in the graph | A fixed text |
| 405 | Not GET, HEAD or OPTIONS | A fixed text |
| 429 | Too many uncached requests from one address | `retry-after: 60` |
| 503 | The database does not answer, is paused, or is not configured | A fixed text, `retry-after: 120` |
| 504 | The database stopped the statement at its time limit (10 seconds) | A fixed text |

An error never holds what the database said. Each message is a fixed text of the Worker.

### The cache

An answer carries `cache-control: public, max-age=300` (the variable `CACHE_SECONDS`), so a browser keeps it for
five minutes. The Worker also stores each answer in the Workers cache for a day. The key holds the environment,
the revision of the last sync, the endpoint and the question in its fixed form, so `?q=Sened` and `?q=sened`
share one stored answer. The Worker reads the revision from the `Meta` node and keeps it in memory for one
minute. A sync that changes the graph changes the revision, so every stored answer of the old graph is left
behind within a minute, without a purge. A sync that changes nothing keeps them.

**While a sync runs, or after one that failed, nothing is stored** (D360). The first change of a sync sets the mark `loading`, the
last one removes it. Until then the Worker answers and says `no-store`, because an answer can hold old and new facts. It reads
the revision again after the rows; when that changed in between, the answer is not stored either. The Worker also reads the
stamp: the database of another museum gives a 503 and gets no heartbeat (`MUSEUM` in the two Wrangler files).

The header `x-graph-cache` says `hit` or `miss`. `health` is never stored. An error is never stored. When the
database stops answering, a stored answer is still served.

### Other origins

The service is open to every site since Set 55 (D379): the variable `ALLOWED_ORIGINS` is `*` in production and in UAT, and every answer carries
`Access-Control-Allow-Origin: *`. A list of exact origins with commas closes it again: then any other origin gets 403 before the database is
asked, and the word `localhost` in the list allows any port of the developer's own computer over http. A request without an `Origin` header (the same origin, or a
command-line tool) always passes. What protects the database is the rate limit and the cache, not the origin.

The service has two addresses that mean the same: `/api/graph/…`, which the pages of the museum use, and `/v1/graph/…`, the address that islam.museum has.
`/v1/graph/mcp` belongs to the MCP server in the site Worker, which asks this service ([21-open-api.md](21-open-api.md)).

### The rate limit

The configuration binds a Cloudflare rate limit, `RATE_LIMITER`: 60 requests a minute for each address. Only a
request that would reach the database is counted; an answer from the cache is not. The reason: the database is
one small Free instance, and each uncached question is at least one statement. The Worker stores no address:
Cloudflare keeps the count. Without the binding, or without the header `cf-connecting-ip`, the Worker answers
the same with no limit. The site Worker must pass the request on with its headers for the limit to work.

### The heartbeat

AuraDB Free pauses an instance that is not used. Once a day a cron trigger runs the Worker's one write:
`MERGE (m:Meta {id: 'heartbeat'}) SET m.at = $at`. `health` shows the time of the last one. The heartbeat
writes one log line a day (`{"event":"graph-heartbeat",…}`), with no visitor data in it.

### What the Worker keeps

Nothing. It sets no cookie, it writes no log line for a request, observability is off in its configuration, and
it stores no address. Every answer carries `x-robots-tag: noindex`.

## 8. The deploy

`deploy.yml` and `deploy-uat.yml` deploy the graph Worker, after the publisher and before the site Worker, because a
service binding to a Worker that does not exist makes the site Worker's deploy fail. The order:

1. **Deploy the graph Worker**: `npx wrangler deploy --config workers/graph/wrangler.<environment>.toml`.
2. **Set the graph Worker's secrets**: a line of Node writes the four `NEO4J_*` values as one JSON object to the standard
   input of `npx wrangler secret bulk`. They are never on a command line and never in a file (D21, D282). A value that
   is not set stops the run, with the name of the secret.
3. Deploy the site Worker, which binds the graph Worker as `GRAPH`.
4. The smoke test asks `/api/graph/health` and one fixed question. An empty or paused database is a warning; everything
   else that is wrong is red (`06-hosting-and-deploy.md`, section 6).

Between steps 1 and 2 of a first deploy the Worker answers 503 ("not configured"), and nothing reaches it yet. A later
`wrangler deploy` keeps the secrets. On 24 December 2026 these steps had not run yet.

**The state of the database never stops a deploy.** The Worker is deployed and connected in any case; when the sync has
run or the instance is resumed, the explorer works without a new deploy.

| | Production | UAT |
|---|---|---|
| Worker | `egypt-museum-graph` | `egypt-museum-graph-uat` |
| Configuration | `workers/graph/wrangler.production.toml` | `workers/graph/wrangler.uat.toml` |
| Service binding in the site Worker | `binding = "GRAPH"`, `service = "egypt-museum-graph"` | `binding = "GRAPH"`, `service = "egypt-museum-graph-uat"` |
| Heartbeat | 04:23 UTC every day | 04:53 UTC every day |

Both Workers read the same database: the museum has one instance and one set of secrets.

The graph Worker cannot be asked directly: it has no route, no workers.dev address and no preview address. Before the
first sync `GET https://<the site's host>/api/graph/health` answers 200 with the status `not-synced`; after it, `ok`.

The site Worker passes the request on as it is (`env.GRAPH.fetch(request)`), so the graph Worker sees the
headers `Origin` and `cf-connecting-ip`. The site Worker answers a
preflight (`OPTIONS`) itself, with 204, and 405 to every other method but GET and HEAD.

## 9. What the Free limits mean, and what to do when the instance was paused or deleted

**Size.** 200,000 nodes and 400,000 relationships. On 24 December 2026 the museum fills 58% of the nodes and 77% of
the relationships (section 2). `health` shows the share. The projection stops at 180,000 and 380,000 and says what it left out (section 3), so a growing
museum does not break the sync: it loads the more important records and leaves out villages first.

**Pause.** Aura's documentation says that a Free instance is paused after 72 hours without activity, and that
a paused instance is deleted when it stays paused for more than 30 days. The notes of islam.museum cite a Neo4j
support article that says that only a write counts as activity. The heartbeat is a write, so either reading of the rule
is met. Three things write it, and each covers a gap of the others (D284):

| Who | When | What it covers |
|---|---|---|
| The cron of the graph Worker of production, and that of UAT | 04:23 and 04:53 UTC every day | The normal state |
| The workflow **Neo4j keep awake** | When the owner starts it. It has no timer, so that a merge never starts writes to the database (D284); the head of the file says how to add one | The time before a first deploy; a Worker that is gone or has lost its secrets. A red run is the sign that the instance is paused |
| The workflow **Neo4j sync** | Monday 05:17 UTC | Nothing of this: a week is longer than 72 hours, and the run skips an empty database. It keeps the records fresh, not the instance awake |

GitHub switches off the schedules of a public repository after 60 days without activity in it. Then only the Workers
are left. A commit, or the button "Enable workflow", brings the schedule back.

**One instance.** This museum has one Free instance. UAT and production read the same graph.

### The instance is paused

Signs: `/api/graph/health` answers 503 ("The graph database is not available. It may be paused or starting."),
the Connections explorer says that the service is resting, the sync fails after its retries, and the runs of
**Neo4j keep awake** are red.

1. Open the Aura console, find the instance `egypt-islam-museum`, and press the resume (play) button on its
   card. Wait until the console shows it as running.
2. Open `/api/graph/health`. The status is `ok` and the counts are as before: a pause loses nothing.
3. Find out why the heartbeat stopped: `health` and the workflow **Neo4j connection check** show the time of the last
   one. Look at the runs of **Neo4j keep awake**, and at the cron events of the graph Worker in Cloudflare's dashboard.

### The instance was deleted, or a new one replaces it

The database is a copy. Nothing in it is the only copy of anything: the records are in git.

1. Create a new AuraDB Free instance in the Aura console. Download its credentials file.
2. Set the four repository secrets `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD` and `NEO4J_DATABASE` from
   that file. The database name is the name in the file, not `neo4j`.
3. Do the first sync again: section 6, steps 1 to 4. The scheduled run skips an empty database, so the
   Monday run does not do this for you. Until then `health` says `not-synced`.
4. Run the deploy workflow. It copies the new secrets to the graph Workers.
5. Open `/api/graph/health`.

### The sync refuses the database

"The database holds N nodes that this sync did not write" or "the database carries the stamp …": the four
secrets point to an instance that holds something else. Check the secrets first. Only when the instance is
this museum's and its content is not needed, empty it in the Aura console (Query: `MATCH (n) DETACH DELETE n`)
and start the first sync. The sync never empties a database that it does not own.

## 10. The tests

`npm test` runs them. None uses a network.

| File | What it checks |
|---|---|
| `tests/graph-projection.test.ts` | The shape of a node and a relationship, the hashes, the order of the cut, what is left out, the same output for the same input |
| `tests/graph-sync.test.ts` | The difference, the batches and pages, every guard, the dry run, the retries, and that no output holds a connection value |
| `tests/graph-worker.test.js` | Routing, validation, that every statement sent is a named constant and that only the heartbeat writes, each endpoint's answer, the cache, other origins, failures, the heartbeat, the rate limit |
| `tests/graph-workflow.test.ts` | The workflow's triggers, permissions, pinned actions and secrets, who may start it by hand, and its decision whether a run writes (the workflow's own shell scripts, run with stand-ins for `gh` and `node`) |
| `tests/graph-instance.test.js` | The check reads and never writes; the heartbeat is the Worker's own statement; no line holds a connection value |
| `tests/workers/site-workerd.test.js` | The graph Worker behind the binding of the site Worker, in the real Workers runtime, with a stand-in database on this machine |
| `tests/graph-live.test.js` | Skipped unless a Neo4j on this computer is named. It holds the stand-in against a real database |

`tests/graph-fake.ts` is the stand-in: a `fetch` that plays the Query API over a graph kept in Maps. It knows
the statements by their exported text and answers any other text as Neo4j answers a syntax error.
`tests/graph-fixture.ts` is a small invented graph; no test depends on the records of the museum, except one
that checks that today's projection is one that the sync accepts.

The stand-in is only as good as its likeness to Neo4j. `tests/graph-live.test.js` checks that likeness: it
syncs the fixture into a real Neo4j and into the stand-in, asks the Worker 24 questions against both, and
compares the answers; then it changes the records, syncs again, and compares again. It accepts a loopback
address only, and the sync's own guards refuse a database that holds anything but the fixture. To run it
against a throwaway local Neo4j:

```
GRAPH_TEST_NEO4J_URI=http://127.0.0.1:7474 GRAPH_TEST_NEO4J_USERNAME=neo4j GRAPH_TEST_NEO4J_PASSWORD=<local password> \
GRAPH_TEST_NEO4J_DATABASE=neo4j node --test tests/graph-live.test.js
```

### The service on your own computer

Nothing here touches Cloudflare or the Aura instance.

1. Start a local Neo4j of the same version and sync into it:
   `NEO4J_URI=http://127.0.0.1:7474 NEO4J_USERNAME=neo4j NEO4J_PASSWORD=<local password> NEO4J_DATABASE=neo4j node tools/graph/sync.ts`.
   An address that starts with `http://` is used as it is, so the same sync that speaks to Aura speaks to a
   local instance.
2. Start the Worker in the local Workers runtime:
   `npx wrangler dev -c workers/graph/wrangler.production.toml --port 8787 --test-scheduled --var NEO4J_URI:http://127.0.0.1:7474 --var NEO4J_USERNAME:neo4j --var NEO4J_PASSWORD:<local password> --var NEO4J_DATABASE:neo4j`.
   Then `curl 'http://127.0.0.1:8787/api/graph/search?q=hatshepsut'`. `curl 'http://127.0.0.1:8787/__scheduled'`
   runs the heartbeat. Remove the folder `workers/graph/.wrangler/` afterwards.
3. The local server of the site passes `/api/graph/` to it with `--graph http://127.0.0.1:8787`
   ([06-hosting-and-deploy.md](06-hosting-and-deploy.md), section 5). This pair was not tried together.

## 11. What was verified, and what was not

Verified on 23 December 2026, on a local Neo4j 2026.11.0 Community (the version of the Aura instance), never
on the Aura instance:

- The Query API answers in the form that the client expects: HTTP 202 with `data.fields` and `data.values`, 401
  with `errors` for a wrong password, 400 with `errors` for an error in a statement.
- The sync loaded today's records (21,811 nodes and 38,437 relationships in 79 statements). A second run wrote
  no node and no relationship.
- Every statement of the Worker ran, in the default language of the server and with the prefixes `CYPHER 5` and
  `CYPHER 25`. The plans use the indexes: the search uses a range seek and a text-index scan on `key`, a lookup
  by id uses the unique index, and `health` reads its two counts from the count stores.
- The live test passed: the stand-in and the real database gave the same answers.
- The Worker ran in the local Workers runtime (`wrangler dev`): each endpoint, the cache, cross-origin requests
  and the scheduled heartbeat. That run found a defect that no unit test had found: the Workers runtime does
  not start a Worker whose entry module exports a number. The entry module now exports the handlers only, and a
  test checks it.

Verified on 24 December 2026, on the Aura instance: the four secrets reach it through the museum's own client, it
answers the statement of `health`, and it is empty (runs
[51622886681](https://github.com/amado2k5/egypt-museum/actions/runs/51622886681), a dry run of the sync, and
[51633615879](https://github.com/amado2k5/egypt-museum/actions/runs/51633615879), the check).

Not verified:

- **No statement that writes ran on the Aura instance**, and no Worker called it.
- **How a paused Aura instance answers.** The Worker and the smoke test take no answer, an answer that is not a result,
  and an error of the database for "resting".
- **Nothing was deployed.** `wrangler deploy --dry-run` accepted both configurations; no deploy was made.
- **The Workers cache behind a service binding.** Cloudflare's documentation says that the cache works for a
  Worker on a custom domain. It does not say what happens in a Worker that is reached only through a service
  binding. If the cache does nothing there, every answer is still correct and browsers still keep answers for
  five minutes; only the load on the database is higher. Check `x-graph-cache` on a second request after the
  first deploy. If it never says `hit`, the site Worker, which is on a custom domain, can store the answers
  itself.
- **The rate limit binding on Cloudflare.** The unit test uses a stand-in for the binding.
- **The cron trigger on Cloudflare.** The scheduled handler ran locally.
- **Whether a read keeps a Free instance active.** The heartbeat is a write, so the service does not depend on
  the answer.
- **How long a sync takes on Aura.**
