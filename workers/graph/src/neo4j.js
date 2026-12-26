// The Worker's only door to the database: Neo4j's Query API over HTTPS
// (https://neo4j.com/docs/query-api/current/query/). One POST for each statement to
// `https://<host>/db/<database>/query/v2`, Basic authentication, parameters always apart from the statement text.
// What the database answers on a failure never goes on to a visitor: every message here is a fixed text.

/**
 * Every message about the database that can leave the Worker. The smoke test of a deploy reads them too
 * (tools/deploy/smoke-parts.mjs): it must tell a database that rests from a Worker that has no connection.
 */
export const SAYS = Object.freeze({
  notConfigured: 'The graph database is not configured.',
  otherStamp: 'The graph database carries the stamp of another museum.',
  refused: 'The graph database refused the connection.',
  silent: 'The graph database did not answer.',
  resting: 'The graph database is not available. It may be paused or starting.',
  error: 'The graph database reported an error.',
  slow: 'The question took too long to answer.',
});

/** A failure of the database or of the road to it. `status` is what the Worker answers with. */
export class GraphUnavailable extends Error {
  constructor(message, status = 503) {
    super(message);
    this.status = status;
  }
}

/**
 * The Query API address of an instance. Aura gives `neo4j+s://<host>`; the Query API is that host over HTTPS. A
 * user part in the address is dropped: credentials travel only in the Authorization header.
 */
export function queryUrl(uri, database) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/.test(String(database ?? ''))) throw new GraphUnavailable(SAYS.notConfigured);
  const m = /^([a-z][a-z0-9+]*):\/\/([^/?#]+)/i.exec(String(uri ?? '').trim());
  if (!m) throw new GraphUnavailable(SAYS.notConfigured);
  const scheme = m[1].toLowerCase();
  const host = m[2].slice(m[2].lastIndexOf('@') + 1);
  if (!/^[A-Za-z0-9.\-[\]:]+$/.test(host)) throw new GraphUnavailable(SAYS.notConfigured);
  const base = scheme === 'http' || scheme === 'https' ? `${scheme}://${host}` : `https://${host.replace(/:\d+$/, '')}`;
  return `${base}/db/${database}/query/v2`;
}

/**
 * Refuses a database that another museum's sync has stamped. `row` is an answer with `found` and `stamp`, from the node
 * `Meta {id: 'sync'}`; the stamp of this museum is the variable MUSEUM. A database without that node is one that no sync has
 * filled yet, and is allowed.
 * @param {{found?: boolean, stamp?: string | null} | undefined} row
 * @param {{MUSEUM?: string}} env
 */
export function assertOwn(row, env) {
  if (row?.found === true && (!env.MUSEUM || row.stamp !== env.MUSEUM)) throw new GraphUnavailable(SAYS.otherStamp);
}

/**
 * @param {{NEO4J_URI?: string, NEO4J_USERNAME?: string, NEO4J_PASSWORD?: string, NEO4J_DATABASE?: string}} env
 * @param {typeof fetch} fetchImpl
 */
export function connect(env, fetchImpl) {
  // All four values are secrets of the Worker. The database name is never guessed.
  if (!env.NEO4J_URI || !env.NEO4J_USERNAME || !env.NEO4J_PASSWORD || !env.NEO4J_DATABASE) {
    throw new GraphUnavailable(SAYS.notConfigured);
  }
  const url = queryUrl(env.NEO4J_URI, env.NEO4J_DATABASE);
  const bytes = new TextEncoder().encode(`${env.NEO4J_USERNAME}:${env.NEO4J_PASSWORD}`);
  const auth = 'Basic ' + btoa(String.fromCharCode(...bytes));
  return {
    /**
     * Runs one statement. `seconds` is the limit that the server puts on the transaction.
     * @returns {Promise<Record<string, any>[]>} one object for each row, keyed by the RETURN names
     */
    async run(statement, parameters = {}, seconds = 10) {
      let res;
      let json;
      try {
        res = await fetchImpl(url, {
          method: 'POST',
          headers: { authorization: auth, 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ statement: statement.replace(/\s+/g, ' ').trim(), parameters, maxExecutionTime: seconds }),
          signal: AbortSignal.timeout((seconds + 5) * 1000),
        });
      } catch {
        throw new GraphUnavailable(SAYS.silent);
      }
      try { json = await res.json(); } catch { json = null; }
      if (res.status === 401 || res.status === 403) throw new GraphUnavailable(SAYS.refused);
      const err = json?.errors?.[0];
      if (err) {
        // A statement that its time limit cut off is the size of the question, not an outage.
        if (/TransactionTimedOut|TransactionTerminated|Terminated/i.test(`${err.code} ${err.message}`)) {
          throw new GraphUnavailable(SAYS.slow, 504);
        }
        throw new GraphUnavailable(SAYS.error);
      }
      if (!res.ok || !json?.data) throw new GraphUnavailable(SAYS.resting);
      const { fields = [], values = [] } = json.data;
      return values.map((v) => Object.fromEntries(fields.map((f, i) => [f, v[i]])));
    },
  };
}
