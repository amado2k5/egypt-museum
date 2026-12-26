// The questions that the graph Worker answers. Each endpoint has two parts. `parse` checks what the visitor sent
// (params.js) and returns the question in one fixed form; it touches no database, so a bad request never reaches
// Neo4j, and the fixed form is the cache key. `run` sends constant statements (statements.js) with the question
// as parameters and shapes the rows.
import { assertOwn } from './neo4j.js';
import * as P from './params.js';
import * as S from './statements.js';

/** The limits of AuraDB Free (docs/engineering/09-graph-service.md). */
export const FREE_TIER = Object.freeze({ nodes: 200_000, relationships: 400_000 });

export const SEARCH_LIMIT = 20;
export const NEIGHBOURS_DEFAULT = 25;
export const NEIGHBOURS_MAX = 100;
export const PATH_LIMIT = 3;
/**
 * How many shortest paths the Worker asks the database for. Two records often name each other (each is the
 * sibling of the other), which gives two paths that say the same thing. The Worker removes such repeats and
 * returns the first three that differ.
 */
export const PATH_FETCH = 12;
/** The most records that one lineage chain returns for one type. */
export const LINEAGE_NODES = 200;
/** The most links of one object, and the most steps upward of one link. No object of the museum comes near them; without a limit one crafted record could keep the database busy. */
export const PROVENANCE_LINKS = 50;
export const PROVENANCE_CHAIN = 200;
export const DIRECTIONS = Object.freeze(['back', 'forward', 'both']);

/** `LOCATED_IN` gives `located_in`: answers name a predicate as schema/predicates.json does. */
const predicate = (type) => String(type).toLowerCase();

/** The keys of an answer's objects, in the order in which they are written. Any other key follows. */
const KEY_ORDER = ['predicate', 'dir', 'a', 'b', 'forward', 'id', 'cls', 'kind', 'label', 'imp', 'start', 'end', 'lat', 'lon', 'own', 'depth', 'from', 'to', 'role'];

/**
 * An object without the keys that have no value, with its keys in a fixed order. Neo4j returns null for a property
 * that a node does not have, and gives the keys of a map in no fixed order.
 */
function tidy(row) {
  const out = {};
  const has = (k) => row[k] !== null && row[k] !== undefined;
  if (!row) return out;
  for (const k of KEY_ORDER) if (has(k)) out[k] = row[k];
  for (const k of Object.keys(row)) if (has(k) && !(k in out)) out[k] = row[k];
  return out;
}
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

async function recordOrNotFound(ctx, id) {
  const [row] = await ctx.db.run(S.RECORDS, { ids: [id] });
  if (!row?.record) throw new P.NotFound(`There is no record "${id}" in the graph.`);
  return tidy(row.record);
}

export const ENDPOINTS = Object.freeze({
  search: {
    example: 'search?q=hatshepsut',
    parse(input) {
      return { q: P.searchText(input.q, 'q') };
    },
    async run(query, ctx) {
      const rows = await ctx.db.run(S.SEARCH, { q: query.q, word: ` ${query.q}`, limit: SEARCH_LIMIT });
      const results = rows.map((r) => tidy(r.record));
      return { results, counts: { results: results.length } };
    },
  },

  neighbours: {
    example: 'neighbours?id=person/hatshepsut&limit=10',
    parse(input) {
      return { id: P.recordId(input.id, 'id'), limit: P.clamp(input.limit, 1, NEIGHBOURS_MAX, NEIGHBOURS_DEFAULT) };
    },
    async run(query, ctx) {
      const [row] = await ctx.db.run(S.NEIGHBOURS, { id: query.id, limit: query.limit });
      if (!row?.record) throw new P.NotFound(`There is no record "${query.id}" in the graph.`);
      const groups = (row.groups ?? []).map((g) => ({
        predicate: predicate(g.type), dir: g.dir, total: Number(g.total), items: (g.items ?? []).map(tidy),
      })).sort((a, b) => byText(b.dir, a.dir) || byText(a.predicate, b.predicate));
      return {
        record: tidy(row.record), groups,
        counts: { groups: groups.length, edges: groups.reduce((n, g) => n + g.total, 0) },
      };
    },
  },

  path: {
    example: 'path?from=person/hatshepsut&to=person/thutmose-iii',
    parse(input) {
      const from = P.recordId(input.from, 'from');
      const to = P.recordId(input.to, 'to');
      if (from === to) throw new P.BadRequest('"from" and "to" are the same record.', 'to');
      return { from, to };
    },
    async run(query, ctx) {
      const found = await ctx.db.run(S.RECORDS, { ids: [query.from, query.to] });
      for (const r of found) if (!r.record) throw new P.NotFound(`There is no record "${r.id}" in the graph.`);
      const cards = Object.fromEntries(found.map((r) => [r.id, tidy(r.record)]));
      // First along the edges that tie two records together. Only when there is no such path does the search
      // also go through chapters, reaches and the museums that keep objects, and the answer says which kind of
      // path it found. When the question itself names a museum, the edge to the museum is one of the first kind.
      const params = { from: query.from, to: query.to, limit: PATH_FETCH };
      const aboutHolder = cards[query.from].cls === 'holder' || cards[query.to].cls === 'holder';
      let via = 'direct';
      let rows = await ctx.db.run(aboutHolder ? S.PATH_HOLDER : S.PATH_DIRECT, params);
      if (!rows.length) {
        via = 'shared';
        rows = await ctx.db.run(S.PATH_ANY, params);
      }
      // A path is known by its records, in order, and the predicates between them. The paths are put in that
      // order, so that the same question always gets the same three, and a repeat is dropped.
      const seen = new Set();
      const paths = rows.map((row) => {
        const nodes = row.nodes.map(tidy);
        const steps = row.steps.map((s, i) => tidy({
          predicate: predicate(s.type), a: s.a, b: s.b, forward: s.a === nodes[i].id, from: s.from, to: s.to, role: s.role,
        }));
        return { key: JSON.stringify([nodes.map((n) => n.id), steps.map((s) => s.predicate)]), path: { length: Number(row.length), nodes, steps } };
      }).sort((x, y) => byText(x.key, y.key) || byText(JSON.stringify(x.path.steps), JSON.stringify(y.path.steps)))
        .filter((p) => !seen.has(p.key) && seen.add(p.key))
        .slice(0, PATH_LIMIT).map((p) => p.path);
      return {
        from: cards[query.from], to: cards[query.to], found: paths.length > 0,
        ...(paths.length ? { via, length: paths[0].length } : {}),
        paths, limits: { steps: S.PATH_STEPS, paths: PATH_LIMIT },
      };
    },
  },

  lineage: {
    example: 'lineage?id=person/ramesses-ii&dir=back',
    parse(input) {
      return { id: P.recordId(input.id, 'id'), dir: P.oneOf(input.dir, 'dir', DIRECTIONS, 'both') };
    },
    async run(query, ctx) {
      const params = { id: query.id, limit: LINEAGE_NODES };
      const [record, back, forward] = await Promise.all([
        recordOrNotFound(ctx, query.id),
        query.dir === 'forward' ? [] : ctx.db.run(S.LINEAGE_BACK, params),
        query.dir === 'back' ? [] : ctx.db.run(S.LINEAGE_FORWARD, params),
      ]);
      const chains = (rows) => S.LINEAGE_TYPES.map((type) => {
        const nodes = rows.filter((r) => r.type === type).map(({ type: _type, ...node }) => tidy({ ...node, depth: Number(node.depth) }));
        return { predicate: predicate(type), nodes, truncated: nodes.length >= LINEAGE_NODES };
      }).filter((c) => c.nodes.length);
      const body = { record, dir: query.dir };
      if (query.dir !== 'forward') body.back = chains(back);
      if (query.dir !== 'back') body.forward = chains(forward);
      const ids = [...new Set([query.id, ...back.map((r) => r.id), ...forward.map((r) => r.id)])].sort();
      const edges = ids.length > 1 ? await ctx.db.run(S.LINEAGE_EDGES, { ids }) : [];
      body.edges = edges.map((e) => tidy({ predicate: predicate(e.type), a: e.a, b: e.b, from: e.from, to: e.to, role: e.role }));
      body.limits = { steps: S.LINEAGE_STEPS, nodes: LINEAGE_NODES };
      return body;
    },
  },

  provenance: {
    example: 'provenance?id=object/rosetta-stone',
    parse(input) {
      return { id: P.recordId(input.id, 'id') };
    },
    async run(query, ctx) {
      const [row] = await ctx.db.run(S.PROVENANCE, { id: query.id, limit: PROVENANCE_LINKS, chain: PROVENANCE_CHAIN });
      if (!row?.record) throw new P.NotFound(`There is no record "${query.id}" in the graph.`);
      const links = (row.links ?? []).map((link) => {
        // One place can be reached by more than one way upward. Keep each place once, at its shortest distance.
        const nearest = new Map();
        for (const step of link.chain ?? []) {
          if (step.id === link.target.id) continue;
          const depth = Number(step.depth);
          if (!nearest.has(step.id) || depth < nearest.get(step.id).depth) nearest.set(step.id, tidy({ ...step, depth }));
        }
        return tidy({
          predicate: predicate(link.type), from: link.from, to: link.to, role: link.role, target: tidy(link.target),
          chain: [...nearest.values()].sort((a, b) => a.depth - b.depth || byText(a.id, b.id)),
        });
      }).sort((a, b) => S.PROVENANCE_TYPES.indexOf(a.predicate.toUpperCase()) - S.PROVENANCE_TYPES.indexOf(b.predicate.toUpperCase()) ||
        byText(a.target.id, b.target.id));
      return { record: tidy(row.record), links, counts: { links: links.length } };
    },
  },
});

/** GET health: how full the database is, what was synced, and the last heartbeat. Works on an empty database. */
export async function health(db, env) {
  const [row] = await db.run(S.HEALTH, {});
  assertOwn(row, env);
  const nodes = Number(row?.nodes ?? 0);
  const relationships = Number(row?.rels ?? 0);
  const percent = (n, max) => Math.round((n / max) * 1000) / 10;
  return {
    endpoint: 'health',
    status: row?.rev ? 'ok' : 'not-synced',
    environment: env.ENVIRONMENT ?? 'production',
    counts: { nodes, relationships },
    limits: {
      nodes: FREE_TIER.nodes, relationships: FREE_TIER.relationships,
      nodes_used_percent: percent(nodes, FREE_TIER.nodes), relationships_used_percent: percent(relationships, FREE_TIER.relationships),
    },
    ...(row?.loading ? { loading: true } : {}),
    graph: tidy({ rev: row?.rev, commit: row?.commit, synced: row?.synced, records: row?.records, edges: row?.edges }),
    heartbeat: tidy({ at: row?.heartbeat, schedule: 'daily' }),
  };
}
