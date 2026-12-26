// A stand-in for Neo4j's Query API: a `fetch` that plays `POST /db/<database>/query/v2` over a graph kept in Maps.
//
// It knows the statements of the sync (tools/graph/sync.ts) and, when the caller passes them, the statements of the
// graph Worker (workers/graph/src/statements.js) by name. Each one is done in plain JavaScript on the stored
// nodes and relationships, with the same order of rows that the Cypher text asks for. A statement that it does not
// know is answered as Neo4j answers a syntax error, so a test fails loudly.
//
// tests/graph-live.test.js runs the same requests against this fake and against a real Neo4j and compares the
// answers, so the fake is held to the real thing where one is at hand.
import * as Q from '../tools/graph/sync.ts';

export type FakeNode = { labels: Set<string>; props: Record<string, unknown> };
export type FakeRel = { a: string; type: string; b: string; props: Record<string, unknown> };
export type Call = { url: string; statement: string; parameters: Record<string, any>; authorization: string; maxExecutionTime: unknown };
/** One prepared failure. The next request consumes it instead of running its statement. */
export type Failure =
  | { kind: 'network'; code?: string }
  | { kind: 'timeout' }
  | { kind: 'status'; status: number; body?: string }
  | { kind: 'neo4j'; code: string; message: string; status?: number };
type Row = Record<string, unknown>;
type Params = Record<string, any>;

const CARD = ['id', 'cls', 'kind', 'label', 'imp', 'start', 'end', 'lat', 'lon', 'own'] as const;
const squeeze = (text: string): string => text.replace(/\s+/g, ' ').trim();
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Cypher puts null last in an ascending order. */
function byValue(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return typeof a === 'number' && typeof b === 'number' ? a - b : byText(String(a), String(b));
}
const order = (...pairs: [unknown, unknown][]): number => {
  for (const [a, b] of pairs) { const c = byValue(a, b); if (c) return c; }
  return 0;
};

export type FakeOptions = {
  username?: string; password?: string; database?: string;
  /** The Worker's statements by name (the STATEMENTS object of workers/graph/src/statements.js). */
  statements?: Record<string, string>;
  /** The lists of the same module that the path, lineage and provenance statements are made from. */
  lists?: { REL_TYPES: readonly string[]; HUB_TYPES: readonly string[]; KEPT_TYPES: readonly string[]; LINEAGE_TYPES: readonly string[]; PROVENANCE_TYPES: readonly string[]; UPWARD_TYPES: readonly string[] };
};

export class FakeNeo4j {
  /** The stored graph. */
  readonly nodes = new Map<string, FakeNode>();
  readonly meta = new Map<string, Record<string, unknown>>();
  rels: FakeRel[] = [];
  /** Nodes with a label that the sync does not write, as another museum's database has. */
  foreign = 0;
  readonly schema: string[] = [];
  readonly calls: Call[] = [];
  readonly failures: Failure[] = [];
  /** How many statements changed, or could have changed, the stored graph. */
  writes = 0;
  readonly username: string;
  readonly password: string;
  readonly database: string;
  readonly #byText = new Map<string, string>();
  readonly #lists: FakeOptions['lists'];

  constructor(options: FakeOptions = {}) {
    this.username = options.username ?? 'reader';
    this.password = options.password ?? 'not-a-real-password';
    this.database = options.database ?? 'testdb';
    this.#lists = options.lists;
    for (const [name, text] of Object.entries(options.statements ?? {})) this.#byText.set(squeeze(text), name);
  }

  get authorization(): string {
    return 'Basic ' + Buffer.from(`${this.username}:${this.password}`, 'utf8').toString('base64');
  }

  /** The `fetch` to hand to the sync client or to the Worker. */
  readonly fetch = async (url: string | URL, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    const body = JSON.parse(String(init.body ?? '{}')) as { statement?: string; parameters?: Params; maxExecutionTime?: unknown };
    const statement = String(body.statement ?? '');
    this.calls.push({ url: String(url), statement, parameters: body.parameters ?? {}, authorization: headers.get('authorization') ?? '', maxExecutionTime: body.maxExecutionTime });
    const failure = this.failures.shift();
    if (failure?.kind === 'network') throw Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo'), { code: failure.code ?? 'ECONNRESET' }) });
    if (failure?.kind === 'timeout') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    if (failure?.kind === 'status') return new Response(failure.body ?? '<html>upstream said no</html>', { status: failure.status });
    if (failure?.kind === 'neo4j') return this.#error(failure.status ?? 400, failure.code, failure.message);
    if (new URL(String(url)).pathname !== `/db/${this.database}/query/v2`) return this.#error(404, 'Neo.ClientError.Database.DatabaseNotFound', 'no such database');
    if (headers.get('authorization') !== this.authorization) return this.#error(401, 'Neo.ClientError.Security.Unauthorized', 'Invalid credential.');
    let rows: Row[];
    try {
      rows = this.#run(squeeze(statement), body.parameters ?? {});
    } catch (e) {
      return this.#error(400, 'Neo.ClientError.Statement.SyntaxError', e instanceof Error ? e.message : String(e));
    }
    const fields = rows.length ? Object.keys(rows[0]) : [];
    return new Response(JSON.stringify({ data: { fields, values: rows.map((r) => fields.map((f) => r[f] ?? null)) }, bookmarks: [] }),
      { status: 202, headers: { 'content-type': 'application/json' } });
  };

  #error(status: number, code: string, message: string): Response {
    return new Response(JSON.stringify({ errors: [{ code, message }] }), { status, headers: { 'content-type': 'application/json' } });
  }

  // ---------- the stored graph ----------

  #card(id: string, extra: Record<string, unknown> = {}): Row {
    const props = this.nodes.get(id)!.props;
    return { ...Object.fromEntries(CARD.map((k) => [k, props[k] ?? null])), ...extra };
  }
  #touching(id: string): { rel: FakeRel; other: string; dir: 'out' | 'in' }[] {
    const out: { rel: FakeRel; other: string; dir: 'out' | 'in' }[] = [];
    for (const rel of this.rels) {
      if (rel.a === id) out.push({ rel, other: rel.b, dir: 'out' });
      else if (rel.b === id) out.push({ rel, other: rel.a, dir: 'in' });
    }
    return out;
  }
  /** The least number of steps from `start` to every record that `step` reaches, at most `max` steps. */
  #depths(start: string, max: number, step: (id: string) => string[]): Map<string, number> {
    const depth = new Map<string, number>([[start, 0]]);
    let frontier = [start];
    for (let d = 1; d <= max && frontier.length; d++) {
      const next: string[] = [];
      for (const id of frontier) for (const to of step(id)) if (!depth.has(to)) { depth.set(to, d); next.push(to); }
      frontier = next;
    }
    depth.delete(start);
    return depth;
  }

  // ---------- the statements ----------

  #run(text: string, p: Params): Row[] {
    const worker = this.#byText.get(text);
    if (worker) return this.#worker(worker, p);
    switch (text) {
      case squeeze(Q.READ_PAGE): {
        const ids = [...this.nodes.keys()].filter((id) => id > p.after).sort().slice(0, p.limit);
        return ids.map((id) => ({
          id, h: this.nodes.get(id)!.props.h ?? null,
          out: this.rels.filter((r) => r.a === id).map((r) => [r.type, r.b, r.props.h ?? null]),
        }));
      }
      case squeeze(Q.READ_META): {
        const m = this.meta.get('sync');
        return [{ found: Boolean(m), stamp: m?.stamp ?? null, commit: m?.commit ?? null, rev: m?.rev ?? null }];
      }
      case squeeze(Q.COUNT_FOREIGN): return [{ n: this.foreign }];
      case squeeze(Q.COUNT_RECORDS): return [{ n: this.nodes.size }];
      case squeeze(Q.COUNT_NODES): return [{ n: this.nodes.size + this.meta.size + this.foreign }];
      case squeeze(Q.COUNT_RELS): return [{ n: this.rels.length }];
      case squeeze(Q.REMOVE_NODES): {
        this.writes++;
        const gone = new Set<string>(p.ids);
        for (const id of gone) this.nodes.delete(id);
        this.rels = this.rels.filter((r) => !gone.has(r.a) && !gone.has(r.b));
        return [];
      }
      case squeeze(Q.MARK_LOADING): {
        this.writes++;
        this.meta.set('sync', { ...(this.meta.get('sync') ?? {}), id: 'sync', stamp: p.stamp, loading: p.rev });
        return [];
      }
      case squeeze(Q.WRITE_META): {
        this.writes++;
        const { loading: _, ...kept } = this.meta.get('sync') ?? {};
        this.meta.set('sync', { ...kept, id: 'sync', stamp: p.stamp, commit: p.commit, rev: p.rev, at: p.at, nodes: p.nodes, rels: p.rels, v: p.v });
        return [];
      }
    }
    if (/^CREATE (CONSTRAINT|INDEX|TEXT INDEX) [a-z_]+ IF NOT EXISTS FOR \(n:[A-Za-z]+\) (REQUIRE|ON) /.test(text)) {
      this.writes++;
      if (!this.schema.includes(text)) this.schema.push(text);
      return [];
    }
    const label = /^[A-Za-z]+$/;
    const type = /^[A-Z][A-Z0-9_]*$/;
    const upsert = /SET n:(\w+)$/.exec(text)?.[1];
    if (upsert && label.test(upsert) && text === squeeze(Q.upsertNodes(upsert))) {
      this.writes++;
      for (const row of p.rows as Record<string, unknown>[]) {
        const node = this.nodes.get(String(row.id)) ?? { labels: new Set(['Record']), props: {} };
        node.props = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined));
        node.labels.add(upsert);
        this.nodes.set(String(row.id), node);
      }
      return [];
    }
    const added = /MERGE \(a\)-\[r:(\w+) /.exec(text)?.[1];
    if (added && type.test(added) && text === squeeze(Q.addRels(added))) {
      this.writes++;
      for (const row of p.rows as { a: string; b: string; h: string; props: Record<string, unknown> }[]) {
        if (!this.nodes.has(row.a) || !this.nodes.has(row.b)) continue;
        const found = this.rels.find((r) => r.a === row.a && r.b === row.b && r.type === added && r.props.h === row.h);
        if (found) found.props = { ...row.props };
        else this.rels.push({ a: row.a, type: added, b: row.b, props: { ...row.props } });
      }
      return [];
    }
    const removed = /\)-\[r:(\w+)\]->\(/.exec(text)?.[1];
    if (removed && type.test(removed) && text === squeeze(Q.removeRels(removed))) {
      this.writes++;
      for (const row of p.rows as { a: string; b: string; h: string | null }[]) {
        this.rels = this.rels.filter((r) => !(r.a === row.a && r.b === row.b && r.type === removed && (r.props.h ?? null) === row.h));
      }
      return [];
    }
    throw new Error(`fake: unknown statement: ${text.slice(0, 120)}`);
  }

  #worker(name: string, p: Params): Row[] {
    const lists = this.#lists;
    if (!lists) throw new Error('fake: the Worker statements need the lists of the statements module');
    switch (name) {
      case 'REVISION': {
        const m = this.meta.get('sync');
        return [{ found: Boolean(m), stamp: m?.stamp ?? null, rev: m?.rev ?? null, commit: m?.commit ?? null, at: m?.at ?? null, loading: m?.loading ?? null }];
      }
      case 'HEALTH': {
        const m = this.meta.get('sync');
        return [{
          nodes: this.nodes.size + this.meta.size + this.foreign, rels: this.rels.length, found: Boolean(m), stamp: m?.stamp ?? null, loading: m?.loading ?? null, commit: m?.commit ?? null, rev: m?.rev ?? null,
          synced: m?.at ?? null, records: m?.nodes ?? null, edges: m?.rels ?? null, heartbeat: this.meta.get('heartbeat')?.at ?? null,
        }];
      }
      case 'HEARTBEAT': {
        this.writes++;
        this.meta.set('heartbeat', { id: 'heartbeat', at: p.at });
        return [{ at: p.at }];
      }
      case 'SEARCH': {
        const rank = (key: string): number => (key === p.q ? 0 : key.startsWith(p.q) ? 1 : 2);
        return [...this.nodes.values()].map((n) => n.props as { id: string; key: string; imp: number })
          .filter((n) => n.key.startsWith(p.q) || n.key.includes(p.word))
          .sort((x, y) => order([rank(x.key), rank(y.key)], [x.imp, y.imp], [[...x.key].length, [...y.key].length], [x.id, y.id]))
          .slice(0, p.limit).map((n) => ({ record: this.#card(n.id) }));
      }
      case 'RECORDS':
        return (p.ids as string[]).map((id) => ({ id, record: this.nodes.has(id) ? this.#card(id) : null }));
      case 'NEIGHBOURS': {
        if (!this.nodes.has(p.id)) return [];
        const rows = this.#touching(p.id).map((t) => ({ ...t, m: this.nodes.get(t.other)!.props }))
          .sort((x, y) => order([x.m.imp, y.m.imp], [x.m.label, y.m.label], [x.m.id, y.m.id], [x.rel.props.h, y.rel.props.h]));
        const groups = new Map<string, { type: string; dir: string; total: number; items: Row[] }>();
        for (const row of rows) {
          const key = `${row.rel.type} ${row.dir}`;
          const group = groups.get(key) ?? { type: row.rel.type, dir: row.dir, total: 0, items: [] };
          group.total++;
          if (group.items.length < p.limit) {
            const { id, cls, kind, label, imp, start, end } = this.#card(row.other);
            group.items.push({ id, cls, kind, label, imp, start, end, from: row.rel.props.from ?? null, to: row.rel.props.to ?? null, role: row.rel.props.role ?? null });
          }
          groups.set(key, group);
        }
        return [{ record: this.#card(p.id), groups: [...groups.values()] }];
      }
      case 'PATH_DIRECT':
      case 'PATH_HOLDER':
      case 'PATH_ANY': {
        if (!this.nodes.has(p.from) || !this.nodes.has(p.to)) return [];
        const out = name === 'PATH_ANY' ? [] : name === 'PATH_HOLDER' ? lists.HUB_TYPES : [...lists.HUB_TYPES, ...lists.KEPT_TYPES];
        const allowed = new Set(lists.REL_TYPES.filter((t) => !out.includes(t)));
        const step = (id: string) => this.#touching(id).filter((t) => allowed.has(t.rel.type));
        const depth = this.#depths(p.from, 6, (id) => step(id).map((t) => t.other));
        const length = depth.get(p.to);
        if (length === undefined) return [];
        depth.set(p.from, 0);
        // Every shortest path, relationship by relationship: walk back from the end through records one step nearer.
        const paths: { nodes: string[]; rels: FakeRel[] }[] = [];
        const walk = (id: string, nodes: string[], rels: FakeRel[]): void => {
          if (id === p.from) { paths.push({ nodes: [id, ...nodes], rels }); return; }
          for (const t of step(id)) if (depth.get(t.other) === depth.get(id)! - 1) walk(t.other, [id, ...nodes], [t.rel, ...rels]);
        };
        walk(p.to, [], []);
        return paths.slice(0, p.limit).map((path) => ({
          nodes: path.nodes.map((id) => this.#card(id)),
          steps: path.rels.map((r) => ({ type: r.type, a: r.a, b: r.b, from: r.props.from ?? null, to: r.props.to ?? null, role: r.props.role ?? null })),
          length,
        }));
      }
      case 'LINEAGE_BACK':
      case 'LINEAGE_FORWARD': {
        if (!this.nodes.has(p.id)) return [];
        const rows: Row[] = [];
        for (const type of lists.LINEAGE_TYPES) {
          const next = (id: string) => this.#touching(id).filter((t) => t.rel.type === type && t.dir === (name === 'LINEAGE_BACK' ? 'out' : 'in')).map((t) => t.other);
          const found = [...this.#depths(p.id, 40, next)].sort((x, y) => x[1] - y[1] || byText(x[0], y[0])).slice(0, p.limit);
          for (const [id, depth] of found) {
            const { cls, kind, label, imp, start, end } = this.#card(id);
            rows.push({ type, id, cls, kind, label, imp, start, end, depth });
          }
        }
        return rows;
      }
      case 'LINEAGE_EDGES': {
        const ids = new Set<string>(p.ids);
        return this.rels.filter((r) => lists.LINEAGE_TYPES.includes(r.type) && ids.has(r.a) && ids.has(r.b))
          .sort((x, y) => order([x.type, y.type], [x.a, y.a], [x.b, y.b], [x.props.h, y.props.h]))
          .map((r) => ({ type: r.type, a: r.a, b: r.b, from: r.props.from ?? null, to: r.props.to ?? null, role: r.props.role ?? null }));
      }
      case 'PROVENANCE': {
        if (!this.nodes.has(p.id)) return [];
        const up = (id: string) => this.#touching(id).filter((t) => t.dir === 'out' && lists.UPWARD_TYPES.includes(t.rel.type)).map((t) => t.other);
        const links = this.#touching(p.id).filter((t) => t.dir === 'out' && lists.PROVENANCE_TYPES.includes(t.rel.type))
          .sort((x, y) => order([x.rel.type, y.rel.type], [x.other, y.other], [x.rel.props.h, y.rel.props.h])).slice(0, p.limit)
          .map((t) => ({
            type: t.rel.type, from: t.rel.props.from ?? null, to: t.rel.props.to ?? null, role: t.rel.props.role ?? null, target: this.#card(t.other),
            chain: [...this.#depths(t.other, 8, up)].map(([id, depth]) => {
              const { cls, kind, label, imp, lat, lon } = this.#card(id);
              return { id, cls, kind, label, imp, lat, lon, depth };
            }).slice(0, p.chain),
          }));
        return [{ record: this.#card(p.id), links }];
      }
    }
    throw new Error(`fake: no stand-in for the statement ${name}`);
  }
}

/** A Workers cache kept in a Map: `match` and `put` by the address of the key request. */
export class FakeCache {
  readonly store = new Map<string, Response>();
  async match(key: Request): Promise<Response | undefined> {
    return this.store.get(key.url)?.clone();
  }
  async put(key: Request, response: Response): Promise<void> {
    this.store.set(key.url, response);
  }
}
