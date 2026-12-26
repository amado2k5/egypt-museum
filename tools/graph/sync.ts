// Makes a Neo4j instance agree with the graph in git, through the HTTP Query API.
// See docs/engineering/09-graph-service.md.
//
//   node tools/graph/sync.ts --dry-run --offline      print the plan against an empty store; needs no credentials
//   node tools/graph/sync.ts --dry-run                read what is stored, print the plan, write nothing
//   node tools/graph/sync.ts                          write the difference
//
// Other arguments: --allow-large-delete, --no-first-load, --min-nodes <n>, --batch <n>, --page <n>, --max-nodes <n>,
// --max-rels <n>, --commit <hash>, --at <time>, --stamp <name>, --summary <file>.
//
// Git is the only source. The sync reads the hash of every stored node and relationship, compares it with the
// projection (tools/graph/project.ts) and writes only what is new, changed or removed, 2,000 rows a statement. A
// run that stops half way leaves hashes that do not match; the next run finishes the work. The script reads no
// clock except for the one time stamp that it stores, and only when it writes and `--at` does not give the time.
//
// The connection comes from NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD and NEO4J_DATABASE in the environment. No
// value of the four is ever printed.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../ingest/lib/paths.ts';
import { Neo4jClient, configFrom, splitStatements, type QueryResult } from './neo4j.ts';
import { FREE_TIER, PROJECTION_VERSION, numberArg, projectData, reportLines, type GraphNode, type GraphRel, type Projection } from './project.ts';

export type Db = { run(statement: string, parameters?: Record<string, unknown>): Promise<QueryResult> };

// ---------- the statements ----------
// Every statement the sync can send is here. A value travels as a parameter. Only a class label or a relationship
// type is written into a text, after `ident` has checked it.

function ident(name: string): string {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) throw new Error(`sync: "${name}" cannot be a label or a relationship type`);
  return name;
}

/** One page of stored records, in id order, each with the type, end and hash of its outgoing relationships. */
export const READ_PAGE = 'MATCH (n:Record) WHERE n.id > $after WITH n ORDER BY n.id LIMIT $limit ' +
  'RETURN n.id AS id, n.h AS h, [(n)-[r]->(m:Record) | [type(r), m.id, r.h]] AS out';
export const READ_META = "OPTIONAL MATCH (m:Meta {id: 'sync'}) RETURN m IS NOT NULL AS found, m.stamp AS stamp, m.commit AS commit, m.rev AS rev";
/** Nodes that this sync did not write. A database that holds any is not this museum's. */
export const COUNT_FOREIGN = 'MATCH (n) WHERE NOT n:Record AND NOT n:Meta RETURN count(n) AS n';
export const COUNT_RECORDS = 'MATCH (n:Record) RETURN count(n) AS n';
export const COUNT_NODES = 'MATCH (n) RETURN count(n) AS n';
export const COUNT_RELS = 'MATCH ()-[r]->() RETURN count(r) AS n';
export const upsertNodes = (label: string): string =>
  `UNWIND $rows AS row MERGE (n:Record {id: row.id}) SET n = row SET n:${ident(label)}`;
export const addRels = (type: string): string =>
  `UNWIND $rows AS row MATCH (a:Record {id: row.a}) MATCH (b:Record {id: row.b}) MERGE (a)-[r:${ident(type)} {h: row.h}]->(b) SET r = row.props`;
export const removeRels = (type: string): string =>
  `UNWIND $rows AS row MATCH (a:Record {id: row.a})-[r:${ident(type)}]->(b:Record {id: row.b}) WHERE r.h = row.h OR (row.h IS NULL AND r.h IS NULL) DELETE r`;
export const REMOVE_NODES = 'UNWIND $ids AS id MATCH (n:Record {id: id}) DETACH DELETE n';
/** Set before the first row changes and gone when the last one is written: until then the graph Worker keeps no answer. */
export const MARK_LOADING = "MERGE (m:Meta {id: 'sync'}) SET m.stamp = $stamp, m.loading = $rev";
export const WRITE_META = "MERGE (m:Meta {id: 'sync'}) SET m.loading = null, m.stamp = $stamp, m.commit = $commit, m.rev = $rev, m.at = $at, m.nodes = $nodes, m.rels = $rels, m.v = $v";

// ---------- the difference ----------

export type StoredRel = { a: string; type: string; b: string; h: string | null };
export type Stored = { nodes: Map<string, string | null>; rels: Map<string, StoredRel> };
export type Plan = {
  nodeNew: GraphNode[]; nodeChanged: GraphNode[]; nodeRemove: string[];
  relAdd: GraphRel[]; relRemove: StoredRel[];
  /** Stored relationships that leave with a removed node; the statement that removes the node removes them. */
  relWithNode: number;
};

const relKey = (a: string, type: string, b: string, h: string | null): string => `${a}|${type}|${b}|${h}`;

/** Reads the id and hash of every stored record and of every relationship between records, in pages. */
export async function readStored(db: Db, page: number): Promise<Stored> {
  const stored: Stored = { nodes: new Map(), rels: new Map() };
  let after = '';
  for (;;) {
    const { rows } = await db.run(READ_PAGE, { after, limit: page });
    for (const row of rows) {
      const id = String(row.id);
      stored.nodes.set(id, typeof row.h === 'string' ? row.h : null);
      for (const out of (row.out as unknown[][] | null) ?? []) {
        const rel: StoredRel = { a: id, type: String(out[0]), b: String(out[1]), h: typeof out[2] === 'string' ? out[2] : null };
        stored.rels.set(relKey(rel.a, rel.type, rel.b, rel.h), rel);
      }
      after = id;
    }
    if (rows.length < page) return stored;
  }
}

/** What a run must do, from the rows wanted and the hashes stored. */
export function plan(want: Projection, stored: Stored): Plan {
  const nodeNew: GraphNode[] = [];
  const nodeChanged: GraphNode[] = [];
  const wanted = new Set<string>();
  for (const n of want.nodes) {
    wanted.add(n.id);
    if (!stored.nodes.has(n.id)) nodeNew.push(n);
    else if (stored.nodes.get(n.id) !== n.props.h) nodeChanged.push(n);
  }
  const nodeRemove = [...stored.nodes.keys()].filter((id) => !wanted.has(id)).sort();
  const leaving = new Set(nodeRemove);
  const wantedRels = new Set<string>();
  const relAdd: GraphRel[] = [];
  for (const r of want.rels) {
    wantedRels.add(r.key);
    if (!stored.rels.has(r.key)) relAdd.push(r);
  }
  const relRemove: StoredRel[] = [];
  let relWithNode = 0;
  for (const [key, rel] of stored.rels) {
    if (wantedRels.has(key)) continue;
    if (leaving.has(rel.a) || leaving.has(rel.b)) relWithNode++;
    else relRemove.push(rel);
  }
  relRemove.sort((x, y) => (relKey(x.a, x.type, x.b, x.h) < relKey(y.a, y.type, y.b, y.h) ? -1 : 1));
  return { nodeNew, nodeChanged, nodeRemove, relAdd, relRemove, relWithNode };
}

// ---------- the guards ----------

/** A run that would remove more than this share of the stored records stops, unless the caller allows it. */
export const DELETE_SHARE = 0.02;
export const DELETE_COUNT = 500;
/** The same for the relationships that would be lost. A relationship that only changed is not lost. */
export const DELETE_RELS = 5_000;

/** True when removing `remove` of `stored` records is a large delete: more than 2% of them, or more than 500. */
export function largeDelete(remove: number, stored: number): boolean {
  return remove > DELETE_COUNT || remove > stored * DELETE_SHARE;
}

/** How many stored relationships the plan takes away without writing another between the same records with the same type. */
export function lostRels(todo: Pick<Plan, 'relAdd' | 'relRemove' | 'relWithNode'>): number {
  const kept = new Map<string, number>();
  for (const r of todo.relAdd) { const k = `${r.a}|${r.type}|${r.b}`; kept.set(k, (kept.get(k) ?? 0) + 1); }
  let lost = todo.relWithNode;
  for (const r of todo.relRemove) {
    const k = `${r.a}|${r.type}|${r.b}`;
    const left = kept.get(k) ?? 0;
    if (left) kept.set(k, left - 1); else lost++;
  }
  return lost;
}

/**
 * A refusal. The run wrote nothing, and the message says what to do. The message holds counts only; `detail` may
 * name records, and goes to the log but not to the job summary.
 */
export class SyncRefused extends Error {
  readonly detail: string;
  /** The plan, when the refusal came after the plan was made. */
  readonly result: SyncResult | null;
  constructor(message: string, detail = '', result: SyncResult | null = null) {
    super(message);
    this.name = 'SyncRefused';
    this.detail = detail;
    this.result = result;
  }
}

/**
 * A run that had nothing to do yet: the schedule found a database that no sync has filled. This is not a failure.
 * The run wrote nothing and ends with exit code 0, and its summary says what to do.
 */
export class SyncSkipped extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SyncSkipped';
  }
}

// ---------- the run ----------

export type SyncOptions = {
  dryRun: boolean;
  allowLargeDelete: boolean;
  minNodes: number;
  /** Rows in one write statement. */
  batch: number;
  /** Records in one page of the read. */
  page: number;
  commit: string;
  /** The time to store, as text. Asked for only when the run writes. */
  at: () => string;
  /** The name that marks the database as this museum's. */
  stamp: string;
  /**
   * False for a run that nobody started (the weekly schedule): it keeps a synced database current, and it leaves
   * a database that no sync has filled yet as it is. The first load is a person's decision.
   */
  firstLoad?: boolean;
  /** The statements of schema.cypher. */
  schema: string[];
  log: (line: string) => void;
};
export type SyncResult = {
  dryRun: boolean; offline: boolean; rev: string; commit: string;
  projection: { nodes: number; rels: number };
  stored: { nodes: number; rels: number };
  plan: { nodeNew: number; nodeChanged: number; nodeRemove: number; relAdd: number; relRemove: number; relWithNode: number };
  /** Rows that write statements carried. All are 0 in a dry run. */
  written: { nodes: number; rels: number; nodesRemoved: number; relsRemoved: number; statements: number };
  /** What the database holds after a run that wrote, Meta nodes included. */
  after: { nodes: number; rels: number } | null;
};

function* chunks<T>(list: readonly T[], size: number): Generator<T[]> {
  for (let i = 0; i < list.length; i += size) yield list.slice(i, i + size);
}
function groupBy<T>(list: readonly T[], key: (item: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const item of list) {
    const k = key(item);
    const group = out.get(k);
    if (group) group.push(item); else out.set(k, [item]);
  }
  return [...out.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}
const count = (result: QueryResult): number => Number(result.rows[0]?.n ?? 0);

/**
 * Makes the database agree with the projection. `db` is null for an offline dry run: the plan is then made against
 * an empty store. The order of the writes keeps the database under the Free limits: removals first, then nodes,
 * then relationships, then the Meta node.
 */
export async function sync(db: Db | null, want: Projection, o: SyncOptions): Promise<SyncResult> {
  if (!db && !o.dryRun) throw new Error('sync: a run that writes needs a database');
  if (want.nodes.length < o.minNodes) {
    throw new SyncRefused(`the projection has ${want.nodes.length} nodes, fewer than --min-nodes ${o.minNodes}. ` +
      'A checkout that is not whole would empty the database, so nothing was read or written.');
  }
  if (want.nodes.length > FREE_TIER.nodes || want.rels.length > FREE_TIER.rels) {
    throw new SyncRefused(`the projection (${want.nodes.length} nodes, ${want.rels.length} relationships) is above the Free limits. Lower --max-nodes or --max-rels.`);
  }

  let stored: Stored = { nodes: new Map(), rels: new Map() };
  if (db) {
    // Is this database this museum's? Another museum's instance must never be written to by mistake.
    const meta = (await db.run(READ_META)).rows[0] ?? {};
    if (meta.found === true && meta.stamp !== o.stamp) {
      throw new SyncRefused(`the database carries the stamp "${String(meta.stamp ?? 'none')}", not "${o.stamp}". ` +
        'The four NEO4J secrets point to an instance that this sync does not own. Nothing was written.');
    }
    const foreign = count(await db.run(COUNT_FOREIGN));
    if (foreign > 0) {
      throw new SyncRefused(`the database holds ${foreign} nodes that this sync did not write. ` +
        'The four NEO4J secrets may point to another instance. Nothing was written.');
    }
    if (o.firstLoad === false && !meta.rev && !o.dryRun) {
      throw new SyncSkipped('the database has never been synced, and a scheduled run does not do the first load. ' +
        'Start the first sync by hand (docs/engineering/09-graph-service.md, section 6). Nothing was written.');
    }
    stored = await readStored(db, o.page);
  }

  const todo = plan(want, stored);
  const result: SyncResult = {
    dryRun: o.dryRun, offline: !db, rev: want.rev, commit: o.commit,
    projection: { nodes: want.nodes.length, rels: want.rels.length },
    stored: { nodes: stored.nodes.size, rels: stored.rels.size },
    plan: {
      nodeNew: todo.nodeNew.length, nodeChanged: todo.nodeChanged.length, nodeRemove: todo.nodeRemove.length,
      relAdd: todo.relAdd.length, relRemove: todo.relRemove.length, relWithNode: todo.relWithNode,
    },
    written: { nodes: 0, rels: 0, nodesRemoved: 0, relsRemoved: 0, statements: 0 },
    after: null,
  };
  o.log(`stored: ${result.stored.nodes} nodes, ${result.stored.rels} relationships${db ? '' : ' (offline: an empty store)'}`);
  o.log(`plan: nodes ${result.plan.nodeNew} new, ${result.plan.nodeChanged} changed, ${result.plan.nodeRemove} to remove; ` +
    `relationships ${result.plan.relAdd} to add, ${result.plan.relRemove} to remove, ${result.plan.relWithNode} more leave with their node`);

  if (largeDelete(todo.nodeRemove.length, stored.nodes.size) && !o.allowLargeDelete) {
    throw new SyncRefused(`the plan removes ${todo.nodeRemove.length} of ${stored.nodes.size} stored nodes: more than ` +
      `${DELETE_SHARE * 100}% or more than ${DELETE_COUNT}. If the graph in git really lost them, run again with --allow-large-delete.`,
      `The first of them: ${todo.nodeRemove.slice(0, 5).join(', ')}`, result);
  }
  const lost = lostRels(todo);
  if ((lost > DELETE_RELS || lost > stored.rels.size * DELETE_SHARE) && !o.allowLargeDelete) {
    throw new SyncRefused(`the plan takes away ${lost} of ${stored.rels.size} stored relationships: more than ` +
      `${DELETE_SHARE * 100}% or more than ${DELETE_RELS}. If the graph in git really lost them, run again with --allow-large-delete.`, '', result);
  }
  if (o.dryRun || !db) {
    o.log('dry run: nothing was written');
    return result;
  }

  const write = async (statement: string, parameters: Record<string, unknown>): Promise<void> => {
    await db.run(statement, parameters);
    result.written.statements++;
  };
  for (const statement of o.schema) await write(statement, {});
  o.log(`schema: ${o.schema.length} statements applied`);
  // From here to the end the rows are a mixture of two versions, and the database says so.
  const p = result.plan;
  if (p.nodeNew + p.nodeChanged + p.nodeRemove + p.relAdd + p.relRemove) await write(MARK_LOADING, { stamp: o.stamp, rev: want.rev });

  // 1. Removals first, so that the database never holds the old rows and the new rows at once.
  for (const [type, group] of groupBy(todo.relRemove, (r) => r.type)) {
    for (const rows of chunks(group, o.batch)) {
      await write(removeRels(type), { rows: rows.map((r) => ({ a: r.a, b: r.b, h: r.h })) });
      result.written.relsRemoved += rows.length;
    }
  }
  for (const ids of chunks(todo.nodeRemove, o.batch)) {
    await write(REMOVE_NODES, { ids });
    result.written.nodesRemoved += ids.length;
  }
  // 2. Nodes, new and changed, for each class label. The properties are replaced whole.
  for (const [label, group] of groupBy([...todo.nodeNew, ...todo.nodeChanged], (n) => n.label)) {
    for (const rows of chunks(group, o.batch)) {
      await write(upsertNodes(label), { rows: rows.map((n) => n.props) });
      result.written.nodes += rows.length;
    }
  }
  // 3. Relationships, for each type. A relationship is named by its ends, its type and its hash.
  for (const [type, group] of groupBy(todo.relAdd, (r) => r.type)) {
    for (const rows of chunks(group, o.batch)) {
      await write(addRels(type), { rows: rows.map((r) => ({ a: r.a, b: r.b, h: r.props.h, props: r.props })) });
      result.written.rels += rows.length;
    }
  }
  // 4. Count what is there. A count that differs from the projection is a defect: the run fails, and the mark of the load stays.
  const records = count(await db.run(COUNT_RECORDS));
  result.after = { nodes: count(await db.run(COUNT_NODES)), rels: count(await db.run(COUNT_RELS)) };
  o.log(`the database now holds ${result.after.nodes} nodes and ${result.after.rels} relationships`);
  if (records !== want.nodes.length || result.after.rels !== want.rels.length) {
    throw new Error(`sync: after the run the database holds ${records} records and ${result.after.rels} relationships; ` +
      `the projection has ${want.nodes.length} and ${want.rels.length}. Run the sync again; if the counts still differ, this is a defect.`);
  }
  // 5. What the database now stands for. The graph Worker reads `rev` and puts it in every cache key.
  await write(WRITE_META, { stamp: o.stamp, commit: o.commit, rev: want.rev, at: o.at(), nodes: want.nodes.length, rels: want.rels.length, v: PROJECTION_VERSION });
  o.log(`written: ${result.written.nodes} nodes, ${result.written.rels} relationships; removed: ${result.written.nodesRemoved} nodes, ` +
    `${result.written.relsRemoved} relationships; ${result.written.statements} statements`);
  return result;
}

// ---------- the report ----------

const n = (value: number): string => value.toLocaleString('en-US');
const sum = (counts: Record<string, number>): number => Object.values(counts).reduce((a, b) => a + b, 0);

/** The job summary: counts only. No record text, no address, no credential. */
export function summary(want: Projection, r: SyncResult | null, refusal: string | null, commit = r?.commit ?? ''): string {
  const left = want.report.left;
  const mode = refusal ? 'refused' : r?.offline ? 'dry run, offline' : r?.dryRun ? 'dry run' : 'written';
  const lines = [
    `### Neo4j sync (${mode})`,
    '',
    `Commit \`${commit.slice(0, 12) || 'unknown'}\`, projection revision \`${want.rev}\`.`,
    '',
    '| | Nodes | Relationships |',
    '|---|---:|---:|',
    `| In the projection | ${n(want.report.nodes)} | ${n(want.report.rels)} |`,
    `| Load limit | ${n(want.report.limits.nodes)} | ${n(want.report.limits.rels)} |`,
    `| Free limit | ${n(FREE_TIER.nodes)} | ${n(FREE_TIER.rels)} |`,
  ];
  if (r) {
    lines.push(
      `| Stored before the run | ${n(r.stored.nodes)} | ${n(r.stored.rels)} |`,
      `| New | ${n(r.plan.nodeNew)} | ${n(r.plan.relAdd)} |`,
      `| Changed | ${n(r.plan.nodeChanged)} | |`,
      `| To remove | ${n(r.plan.nodeRemove)} | ${n(r.plan.relRemove + r.plan.relWithNode)} |`,
    );
    if (r.after) lines.push(`| In the database after the run (bookkeeping nodes included) | ${n(r.after.nodes)} | ${n(r.after.rels)} |`);
  }
  lines.push(
    '',
    `Left out of the projection: ${n(sum(left.classNotLoaded))} records of classes that are not loaded, ` +
    `${n(sum(left.nodeLimit))} records over the node limit, ${n(sum(left.relEndNotLoaded))} edges with an end that is not loaded, ` +
    `${n(sum(left.relLimit))} edges over the relationship limit.`,
  );
  if (r && !refusal) lines.push('', r.dryRun ? 'Nothing was written.' : `Wrote ${n(r.written.statements)} statements.`);
  if (refusal) lines.push('', `**Refused:** ${refusal}`);
  return lines.join('\n') + '\n';
}

// ---------- the command line ----------

export type Args = {
  dryRun: boolean; offline: boolean; allowLargeDelete: boolean; firstLoad: boolean; minNodes: number; batch: number; page: number;
  maxNodes: number | undefined; maxRels: number | undefined; commit: string | undefined; at: string | undefined;
  stamp: string | undefined; summary: string | undefined;
};
const FLAGS = ['dry-run', 'offline', 'allow-large-delete', 'no-first-load'];
const VALUES = ['min-nodes', 'batch', 'page', 'max-nodes', 'max-rels', 'commit', 'at', 'stamp', 'summary'];

export function parseArgs(argv: readonly string[]): Args {
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !(FLAGS.includes(name) || VALUES.includes(name))) throw new Error(`sync: unknown argument "${argv[i]}"`);
    if (VALUES.includes(name)) i++;
  }
  const text = (name: string): string | undefined => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
  const args: Args = {
    dryRun: argv.includes('--dry-run'), offline: argv.includes('--offline'), allowLargeDelete: argv.includes('--allow-large-delete'),
    firstLoad: !argv.includes('--no-first-load'),
    minNodes: numberArg(argv, 'min-nodes') ?? 10_000, batch: numberArg(argv, 'batch') ?? 2_000, page: numberArg(argv, 'page') ?? 5_000,
    maxNodes: numberArg(argv, 'max-nodes'), maxRels: numberArg(argv, 'max-rels'),
    commit: text('commit'), at: text('at'), stamp: text('stamp'), summary: text('summary'),
  };
  if (args.offline && !args.dryRun) throw new Error('sync: --offline is only for a dry run');
  if (args.batch < 1 || args.batch > 10_000) throw new Error('sync: --batch must be from 1 to 10000');
  if (args.page < 1 || args.page > 50_000) throw new Error('sync: --page must be from 1 to 50000');
  if (args.commit !== undefined && !/^[0-9a-f]{7,64}$/.test(args.commit)) throw new Error('sync: --commit must be a commit hash');
  if (args.at !== undefined && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(args.at)) throw new Error('sync: --at must be a UTC time such as 2026-12-24T06:00:00Z');
  if (args.stamp !== undefined && !/^[a-z0-9][a-z0-9.-]{1,60}$/.test(args.stamp)) throw new Error('sync: --stamp must be a short lower-case name');
  return args;
}

/** The commit that the records come from: the argument, the commit of the workflow run, or the checkout. */
export function commitOf(args: Args, env: Record<string, string | undefined>): string {
  if (args.commit) return args.commit;
  if (env.GITHUB_SHA && /^[0-9a-f]{40}$/.test(env.GITHUB_SHA)) return env.GITHUB_SHA;
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return 'unknown'; }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const want = projectData({ maxNodes: args.maxNodes, maxRels: args.maxRels });
  for (const line of reportLines(want)) console.log(line);

  // The name that marks the database: the name of this repository's package, unless the caller gives one.
  const stamp = args.stamp ?? String((JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { name: string }).name);
  const options: SyncOptions = {
    dryRun: args.dryRun, allowLargeDelete: args.allowLargeDelete, firstLoad: args.firstLoad, minNodes: args.minNodes, batch: args.batch, page: args.page,
    commit: commitOf(args, process.env), at: () => args.at ?? new Date().toISOString(), stamp,
    schema: splitStatements(readFileSync(join(ROOT, 'tools', 'graph', 'schema.cypher'), 'utf8')),
    log: (line) => console.log(line),
  };
  const note = (text: string): void => { if (args.summary) appendFileSync(args.summary, text + '\n'); };
  try {
    const db = args.offline ? null : new Neo4jClient(configFrom(process.env));
    const result = await sync(db, want, options);
    note(summary(want, result, null));
    return 0;
  } catch (e) {
    if (e instanceof SyncRefused) {
      console.error(`refused: ${e.message}${e.detail ? ' ' + e.detail : ''}`);
      note(summary(want, e.result, e.message, options.commit));
      return 1;
    }
    if (e instanceof SyncSkipped) {
      console.log(`skipped: ${e.message}`);
      note(`### Neo4j sync (skipped)\n\nCommit \`${options.commit.slice(0, 12)}\`. The run did nothing: ${e.message}`);
      return 0;
    }
    // Any other failure goes to the log, where its message is already free of connection values. The summary
    // holds counts only, so it says no more than that the run failed.
    note('### Neo4j sync\n\n**Failed.** The log of this step says why. Nothing is half done that the next run does not finish.');
    throw e;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  });
}
