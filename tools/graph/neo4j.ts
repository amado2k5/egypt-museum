// A small client for Neo4j's Query API (https://neo4j.com/docs/query-api/current/query/). One HTTPS POST for each
// statement to `https://<host>/db/<database>/query/v2`, Basic authentication, parameters always apart from the
// statement text. No driver and no dependency. The graph Worker speaks to the same address
// (workers/graph/src/neo4j.js).
//
// Nothing here prints the password, the Authorization header, the host or the user part of the address. An error
// message names the Neo4j error code, the HTTP status and the server's own words with those values taken out.

export type Neo4jConfig = { uri: string; username: string; password: string; database: string };
export type Row = Record<string, unknown>;
export type QueryResult = { fields: string[]; values: unknown[][]; rows: Row[] };
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
export type ClientOptions = {
  fetch?: FetchLike;
  /** Tries after the first one. */
  retries?: number;
  /** The time limit of one request, in milliseconds. */
  timeoutMs?: number;
  /** Waits before a retry. Tests pass a function that does not wait. */
  sleep?: (ms: number) => Promise<void>;
};

export const SECRET_NAMES = ['NEO4J_URI', 'NEO4J_USERNAME', 'NEO4J_PASSWORD', 'NEO4J_DATABASE'] as const;

/** A failure of the database or of the road to it. The message is safe to print. */
export class Neo4jError extends Error {
  readonly code: string | undefined;
  readonly status: number | undefined;
  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'Neo4jError';
    this.code = code;
    this.status = status;
  }
}

/**
 * The connection, from the four values that the workflow passes in the environment. All four are required. The
 * database name is never guessed: an Aura database is named after its instance, not `neo4j`.
 */
export function configFrom(env: Record<string, string | undefined>): Neo4jConfig {
  const missing = SECRET_NAMES.filter((k) => !env[k]?.trim());
  if (missing.length) throw new Neo4jError(`neo4j: not set: ${missing.join(', ')}. The sync reads all four from the environment.`);
  return { uri: env.NEO4J_URI!.trim(), username: env.NEO4J_USERNAME!.trim(), password: env.NEO4J_PASSWORD!, database: env.NEO4J_DATABASE!.trim() };
}

/**
 * The Query API address of an instance. Aura gives a Bolt address (`neo4j+s://<host>`); the Query API is the same
 * host over HTTPS on port 443. A local instance is named by its HTTP address as it is. A user part in the address
 * (`user:password@host`) is dropped: credentials travel only in the Authorization header.
 */
export function queryUrl(uri: string, database: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/.test(database)) throw new Neo4jError('neo4j: NEO4J_DATABASE is not a database name');
  const m = /^([a-z][a-z0-9+]*):\/\/([^/?#]+)/i.exec(uri.trim());
  if (!m) throw new Neo4jError('neo4j: NEO4J_URI must have the form neo4j+s://<host> or http(s)://<host>[:port]');
  const scheme = m[1].toLowerCase();
  const host = m[2].slice(m[2].lastIndexOf('@') + 1);
  if (!/^[A-Za-z0-9.\-[\]:]+$/.test(host)) throw new Neo4jError('neo4j: NEO4J_URI does not name a host');
  const base = scheme === 'http' || scheme === 'https' ? `${scheme}://${host}` : `https://${host.replace(/:\d+$/, '')}`;
  return `${base}/db/${database}/query/v2`;
}

/** One statement for each semicolon; lines that start with `//` are comments. How schema.cypher is read. */
export function splitStatements(text: string): string[] {
  return text.split(/\r?\n/).filter((line) => !line.trim().startsWith('//')).join('\n').split(';')
    .map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** The wait before retry number `attempt` (from 1): 1 s, 2 s, 4 s. */
export const retryDelayMs = (attempt: number): number => Math.min(30_000, 1_000 * 2 ** (attempt - 1));

/** What a network failure was, without the address. `fetch` hides the cause in `cause` (ENOTFOUND, ECONNRESET). */
export function networkCause(error: unknown): string {
  const parts: string[] = [];
  let current = error as { name?: unknown; code?: unknown; cause?: unknown } | undefined;
  for (let depth = 0; current && depth < 5; depth++, current = current.cause as typeof current) {
    if (typeof current.code === 'string' && current.code && !parts.includes(current.code)) parts.push(current.code);
    else if (depth === 0 && typeof current.name === 'string' && current.name && current.name !== 'Error' && current.name !== 'TypeError') parts.push(current.name);
  }
  return parts.join(', ') || 'no answer';
}

export class Neo4jClient {
  readonly #url: string;
  readonly #auth: string;
  readonly #fetch: FetchLike;
  readonly #retries: number;
  readonly #timeoutMs: number;
  readonly #sleep: (ms: number) => Promise<void>;
  readonly #hidden: string[];
  /** How many HTTP requests were sent, retries included. */
  requests = 0;

  constructor(config: Neo4jConfig, options: ClientOptions = {}) {
    this.#url = queryUrl(config.uri, config.database);
    this.#auth = 'Basic ' + Buffer.from(`${config.username}:${config.password}`, 'utf8').toString('base64');
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.#retries = options.retries ?? 3;
    this.#timeoutMs = options.timeoutMs ?? 120_000;
    this.#sleep = options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
    // Values that must never appear in a message, longest first.
    this.#hidden = [config.uri, this.#url, new URL(this.#url).host, this.#auth, this.#auth.slice(6), config.password, config.username]
      .filter((v) => v.length >= 3).sort((a, b) => b.length - a.length);
  }

  /** The server's words about a failed statement, cut short, with every connection value taken out. */
  #safe(text: unknown): string {
    let out = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    for (const v of this.#hidden) out = out.split(v).join('<hidden>');
    return out;
  }

  /**
   * Runs one statement in its own transaction. A network failure, a time-out, HTTP 429, HTTP 5xx and a transient
   * Neo4j error are tried again, three times. A refused login or an error in the statement is not.
   */
  async run(statement: string, parameters: Record<string, unknown> = {}): Promise<QueryResult> {
    const body = JSON.stringify({ statement: statement.replace(/\s+/g, ' ').trim(), parameters });
    let last = new Neo4jError('neo4j: the instance did not answer');
    for (let attempt = 0; attempt <= this.#retries; attempt++) {
      if (attempt > 0) await this.#sleep(retryDelayMs(attempt));
      this.requests++;
      let res: Response;
      let text: string;
      try {
        res = await this.#fetch(this.#url, {
          method: 'POST',
          body,
          headers: { authorization: this.#auth, 'content-type': 'application/json', accept: 'application/json' },
          signal: AbortSignal.timeout(this.#timeoutMs),
        });
        text = await res.text();
      } catch (e) {
        last = new Neo4jError(`neo4j: the instance did not answer (${networkCause(e)})`);
        continue;
      }
      if (res.status === 401 || res.status === 403) throw new Neo4jError('neo4j: the instance refused the credentials', 'Unauthorized', res.status);
      let json: { data?: { fields?: string[]; values?: unknown[][] }; errors?: { code?: string; message?: string }[] } | undefined;
      try { json = text ? JSON.parse(text) : {}; } catch { json = undefined; }
      const err = json?.errors?.[0];
      if (err) {
        const code = String(err.code ?? 'unknown');
        const failure = new Neo4jError(`neo4j: the statement failed with ${code} (HTTP ${res.status}): ${this.#safe(err.message)}`, code, res.status);
        if (/\.TransientError\./.test(code)) { last = failure; continue; }
        throw failure;
      }
      if (res.status === 429 || res.status >= 500) { last = new Neo4jError(`neo4j: HTTP ${res.status}`, undefined, res.status); continue; }
      if (!res.ok || !json?.data) throw new Neo4jError(`neo4j: HTTP ${res.status} without a result`, undefined, res.status);
      const fields = json.data.fields ?? [];
      const values = json.data.values ?? [];
      return { fields, values, rows: values.map((v) => Object.fromEntries(fields.map((f, i) => [f, v[i]]))) };
    }
    throw new Neo4jError(`${last.message}, after ${this.#retries + 1} tries. If the instance is paused, resume it in the Aura console and run again.`, last.code, last.status);
  }
}
