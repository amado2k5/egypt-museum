// The MCP server of the museum: an AI assistant asks it questions about the records (docs/engineering/21-open-api.md).
// Model Context Protocol, Streamable HTTP, without a session and without a stream: one POST, one JSON answer. It
// only reads. No AI runs here: a tool looks up records and relations that are already in the museum. The names of the
// tools are those of islam.museum where the question is the same, so an assistant that knows one knows the other.
//
// It keeps nothing of a question and writes nothing to a log. The questions about the graph go to the graph service,
// with the headers of the request, because that service counts requests for each address.

export const PROTOCOL_VERSIONS = Object.freeze(['2025-11-25', '2025-06-18', '2025-03-26']);
/** The longest question, in bytes, and the most messages in one POST. */
export const MAX_BODY = 32 * 1024;
export const MAX_BATCH = 10;
/** The most relations of a record that one answer lists. The record's own address has more. */
export const MAX_CONNECTIONS = 60;

const SLUG = '^[a-z]+/[a-z0-9-]{1,96}$';
const slug = (description) => ({ type: 'string', pattern: SLUG, description });
const tool = (name, title, description, properties, required) => ({
  name, title, description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
  annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
});

export const TOOLS = Object.freeze([
  tool('find_entity', 'Find a record by name', 'Look up records of the Egypt museum by the start of a word in their English name, and get their ids. Use it first when you have a name and no id. Every period is here, from prehistory to today.', {
    query: { type: 'string', minLength: 2, maxLength: 80, description: 'A name or the start of one, for example "Hatshepsut", "Karnak" or "Umm Kulthum".' },
    limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
  }, ['query']),
  tool('get_record', 'One record with its sources', 'Everything the museum holds on one record: names, dates, summary, facts, the article if there is one, pictures with their licences, relations, and the sources of all of it. Quote the sources, not the tool.', {
    slug: slug('The record, as class/slug, for example person/hatshepsut, place/luxor or object/rosetta-stone.'),
  }, ['slug']),
  tool('get_entity_neighborhood', 'The records around a record', 'The records tied to one record, in groups by relation and direction, with the number in each group.', {
    slug: slug('The record at the centre, as class/slug.'),
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 25, description: 'The most records of each group.' },
  }, ['slug']),
  tool('find_historical_connection', 'How two records are connected', 'The shortest recorded connections between two records, step by step, each step a named relation.', {
    from: slug('The record to start from, as class/slug.'), to: slug('The record to reach, as class/slug.'),
  }, ['from', 'to']),
  tool('trace_succession', 'Who came before and after', 'The chains of succession and of descent around a ruler, a state or a period.', {
    slug: slug('The record, as class/slug, for example person/ramesses-ii.'),
    direction: { type: 'string', enum: ['back', 'forward', 'both'], default: 'both' },
  }, ['slug']),
  tool('trace_provenance', 'From findspot to museum', 'Where an object was found or made, the places that hold that place, and the museum that keeps the object today.', {
    slug: slug('The object, as object/slug.'),
  }, ['slug']),
]);

const INSTRUCTIONS = 'The Egypt museum (egypt.islam.museum) is an open digital museum of Egypt from the first people in the Nile valley to today, a sister museum of islam.museum. '
  + 'These tools read its records and never write text. Records are named class/slug (person/hatshepsut, place/luxor). Call find_entity first when you only have a name, then get_record. '
  + 'Every record names its sources: quote those. A missing relation or path means that it is not recorded, not that it did not exist; say so and infer none. '
  + 'Years below zero are BCE. The terms of each record are in its field "licence"; each picture has its own.';

/** The path and query of the graph service for a tool. */
function graphQuestion(name, a) {
  const q = (endpoint, params) => `/v1/graph/${endpoint}?${new URLSearchParams(params)}`;
  switch (name) {
    case 'find_entity': return q('search', { q: a.query });
    case 'get_entity_neighborhood': return q('neighbours', { id: a.slug, limit: String(a.limit ?? 25) });
    case 'find_historical_connection': return q('path', { from: a.from, to: a.to });
    case 'trace_succession': return q('lineage', { id: a.slug, dir: a.direction ?? 'both' });
    case 'trace_provenance': return q('provenance', { id: a.slug });
    default: return null;
  }
}

/** What is wrong with the arguments of a tool, in words, or null. */
export function wrongArguments(schema, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return 'The arguments must be an object.';
  for (const name of Object.keys(args)) if (!Object.hasOwn(schema.properties, name)) return `There is no argument "${name}".`;
  for (const name of schema.required) if (args[name] === undefined) return `"${name}" is required.`;
  for (const [name, value] of Object.entries(args)) {
    const p = schema.properties[name];
    if (p.type === 'integer' && !(Number.isInteger(value) && value >= p.minimum && value <= p.maximum)) return `"${name}" must be a whole number from ${p.minimum} to ${p.maximum}.`;
    if (p.type === 'string') {
      if (typeof value !== 'string') return `"${name}" must be a text.`;
      if (p.pattern && !new RegExp(p.pattern).test(value)) return `"${name}" must be a record id of the form class/slug.`;
      if (p.minLength && (value.length < p.minLength || value.length > p.maxLength)) return `"${name}" must have ${p.minLength} to ${p.maxLength} characters.`;
      if (p.enum && !p.enum.includes(value)) return `"${name}" must be one of: ${p.enum.join(', ')}.`;
    }
  }
  return null;
}

const said = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
const failed = (text) => ({ content: [{ type: 'text', text }], isError: true });

async function callTool(params, request, deps) {
  const found = TOOLS.find((t) => t.name === params?.name);
  if (!found) return null;
  const args = params.arguments ?? {};
  const wrong = wrongArguments(found.inputSchema, args);
  if (wrong) return failed(wrong);
  if (found.name === 'get_record') {
    const text = await deps.record(args.slug);
    if (text === null) return failed(`There is no record "${args.slug}". Use find_entity to find the id of a name.`);
    const record = JSON.parse(text);
    if (record.connections?.length > MAX_CONNECTIONS) {
      record.connections = record.connections.slice(0, MAX_CONNECTIONS);
      record.connections_note = `The first ${MAX_CONNECTIONS} are here; connection_counts has the totals, and ${record.api} has more.`;
    }
    return said(record);
  }
  if (!deps.graph) return failed('The graph service is not connected. get_record still answers.');
  const headers = new Headers(request.headers);
  for (const name of ['content-type', 'content-length', 'accept', 'origin']) headers.delete(name);
  const answer = await deps.graph(new Request(`${deps.origin}${graphQuestion(found.name, args)}`, { headers }));
  const body = await answer.json().catch(() => null);
  if (answer.status !== 200 || !body) return failed(`${body?.error?.message ?? 'The graph service failed.'}${answer.status >= 500 ? ' get_record still answers for an id that you know.' : ''}`);
  if (found.name === 'find_entity') {
    const results = body.results.slice(0, args.limit ?? 10).map((r) => ({ ...r, page: `${deps.origin}/${r.id}/`, record: `${deps.origin}/api/v1/${r.id}.json` }));
    return said({ ...body, results, counts: { results: results.length } });
  }
  return said(body);
}

/** The answer to one JSON-RPC message, or null for a message that wants none. */
async function answerOne(message, request, deps) {
  const id = message?.id;
  const error = (code, text) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message: text } });
  if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0') return error(-32600, 'This is not a JSON-RPC 2.0 message.');
  // An answer to a question that this server never asks.
  if (message.method === undefined && ('result' in message || 'error' in message)) return null;
  if (typeof message.method !== 'string') return error(-32600, 'The message names no method.');
  // A notification has no id and gets no answer.
  if (id === undefined) return null;
  const result = (value) => ({ jsonrpc: '2.0', id, result: value });
  switch (message.method) {
    case 'initialize': {
      const asked = message.params?.protocolVersion;
      return result({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'egypt-museum', title: 'Egypt museum (egypt.islam.museum)', version: '1.0.0', websiteUrl: `${deps.origin}/about/api/` },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping': return result({});
    case 'tools/list': return result({ tools: TOOLS });
    case 'tools/call': {
      const value = await callTool(message.params, request, deps);
      return value ? result(value) : error(-32602, 'There is no such tool. See tools/list.');
    }
    default: return error(-32601, `Method not found: ${message.method.slice(0, 80)}`);
  }
}

/** The text of the request, or null when it is longer than MAX_BODY. It stops reading there. */
async function bodyOf(request) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.byteLength; }
  return new TextDecoder().decode(all);
}

/**
 * Answers a request to the MCP address: { status, body, headers }. `deps.record(id)` gives the JSON text of a record
 * or null, `deps.graph(request)` asks the graph service (null when there is none), and `deps.origin` is this host.
 */
export async function answerMcp(request, deps) {
  const refuse = (status, code, message, headers) => ({ status, body: `${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code, message } })}\n`, headers });
  if (request.method !== 'POST') return refuse(405, -32600, `This is an MCP server: send a POST. It keeps no session and opens no stream. See ${deps.origin}/about/api/.`, { allow: 'POST, OPTIONS' });
  const text = await bodyOf(request);
  if (text === null) return refuse(413, -32600, 'The message is too long.');
  let message;
  try {
    message = JSON.parse(text);
  } catch {
    return refuse(400, -32700, 'The message is not JSON.');
  }
  if (!Array.isArray(message)) {
    const answer = await answerOne(message, request, deps);
    return answer ? { status: 200, body: `${JSON.stringify(answer)}\n` } : { status: 202, body: null };
  }
  if (!message.length || message.length > MAX_BATCH) return refuse(400, -32600, `Send 1 to ${MAX_BATCH} messages.`);
  const answers = (await Promise.all(message.map((m) => answerOne(m, request, deps)))).filter(Boolean);
  return answers.length ? { status: 200, body: `${JSON.stringify(answers)}\n` } : { status: 202, body: null };
}
