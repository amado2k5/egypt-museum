// Every statement that the graph Worker can send to Neo4j. There is no other Cypher in the Worker.
//
// Each text is a constant. It is made when the module loads, from the closed lists in this file, and never from
// what a visitor sent. A visitor's input reaches a statement only as a parameter (`$id`, `$q`, `$limit`), after
// params.js has checked it. The Worker reads only: its one write is the daily heartbeat.

/**
 * The relationship types of the projection: the predicates of schema/predicates.json in capitals, in the order of
 * that file. tests/graph-worker.test.js fails if this list and the schema differ.
 */
export const REL_TYPES = Object.freeze([
  'LOCATED_IN', 'PART_OF', 'ON_REACH', 'IN_PERIOD', 'UNDER_STATE', 'IN_REIGN_OF', 'FOLLOWS', 'SUCCESSOR_OF', 'RULER_OF',
  'HELD_OFFICE', 'CAPITAL_OF', 'MEMBER_OF', 'CHILD_OF', 'SPOUSE_OF', 'SIBLING_OF', 'RELATIVE_OF', 'BORN_IN', 'DIED_IN',
  'BURIED_IN', 'LIVED_IN', 'WORKED_IN', 'TRAVELLED_TO', 'EDUCATED_AT', 'STUDENT_OF', 'TEACHER_OF', 'INFLUENCED_BY',
  'BUILT', 'DESIGNED_BY', 'COMMISSIONED_BY', 'COMMISSIONED', 'PATRON_OF', 'FOUNDED_BY', 'FOUNDER_OF', 'FOUNDED_IN',
  'NAMED_AFTER', 'AUTHOR_OF', 'NOTABLE_WORK', 'WRITTEN_BY', 'DIRECTED_BY', 'COMPOSED_BY', 'FEATURES', 'ABOUT', 'DEPICTS',
  'EXAMPLE_OF', 'MADE_OF', 'HELD_BY',
  'FOUND_AT', 'MADE_IN', 'EXCAVATED_BY', 'DEDICATED_TO', 'OCCURRED_AT', 'HAD_PARTICIPANT', 'PARTICIPATED_IN',
  'RELATED_TO', 'SAME_AS', 'NEAR', 'NAMESAKE_NEAR', 'PLATE_OF', 'INSCRIBED_WITH',
]);

/**
 * The types that lead a path astray: the two that give a record its chapter and its reach, and the like names.
 * Thousands of records share one chapter, so a path through a chapter says little; and that two villages have a
 * like name says nothing about their history. The same is true of two amulets that are both of faience. A path search
 * tries every other type first.
 */
export const HUB_TYPES = Object.freeze(['IN_PERIOD', 'ON_REACH', 'NAMESAKE_NEAR', 'EXAMPLE_OF', 'MADE_OF']);
/**
 * The type that says which museum or library keeps an object. Thousands of objects share one museum, so a path
 * through a museum says only that two objects are kept in one place today. A path search leaves this type out as
 * well, unless one of the two records of the question is itself a museum or a library.
 */
export const KEPT_TYPES = Object.freeze(['HELD_BY']);
/** The types that make a chain: who ruled after whom, what came after what, who is the child of whom. */
export const LINEAGE_TYPES = Object.freeze(['SUCCESSOR_OF', 'FOLLOWS', 'CHILD_OF']);
/** The types that say where an object was found, where it was made, who holds it and where it is. */
export const PROVENANCE_TYPES = Object.freeze(['FOUND_AT', 'MADE_IN', 'HELD_BY', 'LOCATED_IN']);
/** The types that lead from a place or a monument to what contains it. */
export const UPWARD_TYPES = Object.freeze(['LOCATED_IN', 'PART_OF']);

/** The longest path, the longest chain, and the longest way upward, in steps. */
export const PATH_STEPS = 6;
export const LINEAGE_STEPS = 40;
export const UPWARD_STEPS = 8;

function types(list) {
  for (const t of list) if (!/^[A-Z][A-Z0-9_]*$/.test(t) || !REL_TYPES.includes(t)) throw new Error(`statements: "${t}" is not a relationship type`);
  return list.join('|');
}
function steps(n) {
  if (!Number.isInteger(n) || n < 1 || n > 40) throw new Error(`statements: ${n} is not a number of steps`);
  return n;
}

/** A record as an answer shows it. */
const card = (v) => `${v}{.id, .cls, .kind, .label, .imp, .start, .end, .lat, .lon, .own}`;
/** The qualifiers of a relationship. */
const quals = (r) => `from: ${r}.from, to: ${r}.to, role: ${r}.role`;

/** What the database stands for, and whose it is. `rev` is part of every cache key; `loading` is there while a sync changes the rows. No parameters. */
export const REVISION = `OPTIONAL MATCH (m:Meta {id: 'sync'}) RETURN m IS NOT NULL AS found, m.stamp AS stamp, m.rev AS rev, m.commit AS commit, m.at AS at, m.loading AS loading`;

/** How full the database is, what was synced, and the last heartbeat. No parameters. */
export const HEALTH = `
OPTIONAL MATCH (m:Meta {id: 'sync'})
OPTIONAL MATCH (b:Meta {id: 'heartbeat'})
RETURN COUNT { (n) } AS nodes, COUNT { ()-[r]->() } AS rels, m IS NOT NULL AS found, m.stamp AS stamp, m.loading AS loading,
  m.commit AS commit, m.rev AS rev, m.at AS synced, m.nodes AS records, m.rels AS edges, b.at AS heartbeat`;

/**
 * Records whose folded label, or a word of it, starts with the text. An exact match comes first, then a label
 * that starts with the text, then the more important record. Parameters: q (folded), word (a space and q), limit.
 */
export const SEARCH = `
MATCH (n:Record)
WHERE n.key STARTS WITH $q OR n.key CONTAINS $word
WITH n ORDER BY CASE WHEN n.key = $q THEN 0 WHEN n.key STARTS WITH $q THEN 1 ELSE 2 END, n.imp, size(n.key), n.id
LIMIT $limit
RETURN ${card('n')} AS record`;

/** The records named, each as a card, or null when there is no such record. Parameters: ids. */
export const RECORDS = `
UNWIND $ids AS id
OPTIONAL MATCH (n:Record {id: id})
RETURN id, CASE WHEN n IS NULL THEN null ELSE ${card('n')} END AS record`;

/**
 * The edges of one record, grouped by type and direction. Each group has its total and its first `limit` records,
 * the more important first. Parameters: id, limit.
 */
export const NEIGHBOURS = `
MATCH (n:Record {id: $id})
OPTIONAL MATCH (n)-[r]-(m:Record)
WITH n, r, m, CASE WHEN r IS NULL THEN null WHEN startNode(r) = n THEN 'out' ELSE 'in' END AS dir
ORDER BY m.imp, m.label, m.id, r.h
WITH n, type(r) AS type, dir, count(r) AS total, collect(m{.id, .cls, .kind, .label, .imp, .start, .end, ${quals('r')}})[..$limit] AS items
RETURN ${card('n')} AS record,
  collect(CASE WHEN type IS NULL THEN null ELSE {type: type, dir: dir, total: total, items: items} END) AS groups`;

const path = (list) => `
MATCH (a:Record {id: $from}), (b:Record {id: $to})
MATCH p = allShortestPaths((a)-[:${types(list)}*..${steps(PATH_STEPS)}]-(b))
WITH p LIMIT $limit
RETURN [n IN nodes(p) | ${card('n')}] AS nodes,
  [r IN relationships(p) | {type: type(r), a: startNode(r).id, b: endNode(r).id, ${quals('r')}}] AS steps,
  length(p) AS length`;

/**
 * The shortest paths between two records, at most six steps, without the hub types and without the type that
 * names the holder of an object. Parameters: from, to, limit.
 */
export const PATH_DIRECT = path(REL_TYPES.filter((t) => !HUB_TYPES.includes(t) && !KEPT_TYPES.includes(t)));
/** The same with the type that names the holder: for a question about a museum or a library. Parameters: from, to, limit. */
export const PATH_HOLDER = path(REL_TYPES.filter((t) => !HUB_TYPES.includes(t)));
/** The same along every type: the fallback when there is no direct path. Parameters: from, to, limit. */
export const PATH_ANY = path(REL_TYPES);

const chain = (type, forward) => `
MATCH (s:Record {id: $id})
MATCH p = (s)${forward ? '<' : ''}-[:${types([type])}*1..${steps(LINEAGE_STEPS)}]-${forward ? '' : '>'}(m:Record)
WHERE m <> s
WITH m, min(length(p)) AS depth ORDER BY depth, m.id LIMIT $limit
RETURN '${type}' AS type, m.id AS id, m.cls AS cls, m.kind AS kind, m.label AS label, m.imp AS imp, m.start AS start, m.end AS end, depth`;
const lineage = (forward) => LINEAGE_TYPES.map((t) => chain(t, forward)).join('\nUNION ALL');

/**
 * The chains of one record, at most forty steps, one chain for each lineage type. Back follows the edges as git
 * writes them: to the predecessor, to what came before, to the parent. Parameters: id, limit (records for each type).
 */
export const LINEAGE_BACK = lineage(false);
/** The same against the edges: to the successor, to what came after, to the children. Parameters: id, limit. */
export const LINEAGE_FORWARD = lineage(true);

/** The lineage edges between the records named. Parameters: ids. */
export const LINEAGE_EDGES = `
MATCH (a:Record)-[r:${types(LINEAGE_TYPES)}]->(b:Record)
WHERE a.id IN $ids AND b.id IN $ids
WITH a, b, r ORDER BY type(r), a.id, b.id, r.h
RETURN type(r) AS type, a.id AS a, b.id AS b, r.from AS from, r.to AS to, r.role AS role`;

/**
 * Where an object was found and made, who holds it and where it is; and for each of those, the way upward through
 * the places and monuments that contain it. Parameters: id, limit (links), chain (steps upward for each link).
 */
export const PROVENANCE = `
MATCH (o:Record {id: $id})
OPTIONAL MATCH (o)-[r:${types(PROVENANCE_TYPES)}]->(t:Record)
WITH o, r, t ORDER BY type(r), t.id, r.h LIMIT $limit
RETURN ${card('o')} AS record,
  collect(CASE WHEN r IS NULL THEN null ELSE {type: type(r), ${quals('r')}, target: ${card('t')},
    chain: [p = (t)-[:${types(UPWARD_TYPES)}*1..${steps(UPWARD_STEPS)}]->(u:Record) | u{.id, .cls, .kind, .label, .imp, .lat, .lon, depth: length(p)}][..$chain]} END) AS links`;

/**
 * The heartbeat: the one write of the Worker. AuraDB Free pauses an instance after 72 hours without activity, so
 * the cron trigger runs this once a day. Parameters: at (the time, as text).
 */
export const HEARTBEAT = `MERGE (m:Meta {id: 'heartbeat'}) SET m.at = $at RETURN m.at AS at`;

/** Every statement by name. The tests read this to check each text. */
export const STATEMENTS = Object.freeze({
  REVISION, HEALTH, SEARCH, RECORDS, NEIGHBOURS, PATH_DIRECT, PATH_HOLDER, PATH_ANY, LINEAGE_BACK, LINEAGE_FORWARD, LINEAGE_EDGES, PROVENANCE, HEARTBEAT,
});
