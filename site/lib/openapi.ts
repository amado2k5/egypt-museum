// The description of the open API in OpenAPI 3.1, from which a program or an AI assistant learns every address
// (docs/engineering/21-open-api.md). The classes and the example come from the data.
import type { Store } from './store.ts';

type Json = Record<string, unknown>;

export function openapi(store: Store, classes: string[], example: string): Json {
  const origin = store.site.origin as string;
  const [cls, slug] = example.split('/');
  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
  const ok = (description: string, schema: Json, type = 'application/json') => ({ description, content: { [type]: { schema } } });
  const notFound = { description: 'There is no such record.', content: { 'application/json': { schema: ref('Error') } } };
  const id = (name: string, description: string, value: string) => ({ name, in: 'query', required: true, description, schema: { type: 'string', pattern: '^[a-z]+/[a-z0-9-]{1,96}$' }, example: value });
  const get = (operationId: string, tag: string, summary: string, parameters: Json[], responses: Json, description?: string) => ({ get: { operationId, tags: [tag], summary, ...(description ? { description } : {}), ...(parameters.length ? { parameters } : {}), responses } });
  const inPath = (name: string, description: string, value: string, schema: Json = { type: 'string' }) => ({ name, in: 'path', required: true, description, schema, example: value });
  const classParam = inPath('class', 'The class of the record.', cls!, { type: 'string', enum: classes });
  const live = (body: string) => ({
    200: ok(body, { type: 'object' }), 400: { description: 'A parameter is missing or wrong.', content: { 'application/json': { schema: ref('Error') } } }, 404: notFound,
    429: { description: 'More than 60 new questions in a minute from one address. Wait a minute.' }, 503: { description: 'The graph database rests. The JSON files still answer.' },
  });
  const text = { type: 'string' };
  return {
    openapi: '3.1.0',
    info: {
      title: `${store.site.title}: open API`, version: '1.0.0', summary: 'Every record of an open digital museum of Egypt, from the first people in the Nile valley to today.',
      description: `Read-only, free, no key and no account. Every record names its sources: quote those. The terms of a record stand in its field "licence". Guide: ${origin}/about/api/. An MCP server for AI assistants is at ${origin}/v1/graph/mcp (Streamable HTTP, POST).`,
      contact: { name: store.site.title, url: `${origin}/about/api/`, email: store.site.email },
      license: { name: 'CC0 1.0 for the work of the museum on a record; see the field "licence" of each record', url: `${origin}/about/licences/` },
    },
    servers: [{ url: origin }],
    tags: [{ name: 'records', description: 'Files that are always there.' }, { name: 'graph', description: 'Live questions about how records are connected.' }],
    paths: {
      '/api/v1/index.json': get('getIndex', 'records', 'The front door: the classes and every other address', [], { 200: ok('The index.', { type: 'object' }) }),
      '/api/v1/{class}/{slug}.json': get('getRecord', 'records', 'One record with its sources, its article, its pictures and its relations', [classParam, inPath('slug', 'The name of the record inside its class.', slug!)], { 200: ok('The record.', ref('Record')), 301: { description: 'The record has a new id.' }, 404: notFound }),
      '/api/v1/{class}/index.json': get('listClass', 'records', 'The records of a class, or the files that list them', [classParam], { 200: ok('The list: "records", or "shards" for a class of more than 2,000 records.', ref('ClassIndex')) }),
      '/api/v1/shards/class/{class}/{key}.json': get('getShard', 'records', 'One part of the list of a large class', [classParam, inPath('key', 'The key of the part, from the index of the class.', '001')], { 200: ok('Up to 2,000 rows.', ref('ClassIndex')) }),
      '/api/v1/meta/index.json': get('getMeta', 'records', 'The version, the day and the numbers', [], { 200: ok('The numbers.', { type: 'object' }) }),
      '/api/v1/meta/coverage.json': get('getCoverage', 'records', 'How many records of each class have dates, a place, an article or a picture', [], { 200: ok('The numbers.', { type: 'object' }) }),
      '/api/v1/meta/words.json': get('getWords', 'records', 'What the relations, kinds and licences mean', [], { 200: ok('The words.', { type: 'object' }) }),
      '/api/v1/graph/nodes.ndjson.gz': get('getNodes', 'records', 'Every record as one line', [], { 200: ok('Gzip-compressed JSON Lines.', { type: 'string', format: 'binary' }, 'application/gzip') }),
      '/api/v1/graph/edges.ndjson.gz': get('getEdges', 'records', 'Every relation as one line', [], { 200: ok('Gzip-compressed JSON Lines: from, type, to, with, source.', { type: 'string', format: 'binary' }, 'application/gzip') }),
      '/data/index.json': get('getDownloads', 'records', 'The source records as files, one for each class, with their terms', [], { 200: ok('The files.', { type: 'object' }) }),
      '/v1/graph/health': get('graphHealth', 'graph', 'How the graph database is', [], { 200: ok('The state.', { type: 'object' }), 503: { description: 'The graph database rests.' } }),
      '/v1/graph/search': get('graphSearch', 'graph', 'Records by the start of a word in their English name', [{ name: 'q', in: 'query', required: true, description: 'At least two letters.', schema: { type: 'string', minLength: 2, maxLength: 80 }, example: 'karnak' }], live('Up to 20 records.')),
      '/v1/graph/neighbours': get('graphNeighbours', 'graph', 'The records tied to one record, by relation', [id('id', 'The record.', 'person/hatshepsut'), { name: 'limit', in: 'query', description: 'The most records of each group.', schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 } }], live('The groups.')),
      '/v1/graph/path': get('graphPath', 'graph', 'The shortest connections between two records', [id('from', 'The first record.', 'person/hatshepsut'), id('to', 'The second record.', 'person/thutmose-iii')], live('Up to three paths.')),
      '/v1/graph/lineage': get('graphLineage', 'graph', 'Chains of succession and descent', [id('id', 'The record.', 'person/ramesses-ii'), { name: 'dir', in: 'query', schema: { type: 'string', enum: ['back', 'forward', 'both'], default: 'both' } }], live('The chains.')),
      '/v1/graph/provenance': get('graphProvenance', 'graph', 'From findspot to museum', [id('id', 'The object.', 'object/rosetta-stone')], live('The links.')),
    },
    components: {
      schemas: {
        Error: { type: 'object', properties: { error: { type: 'object', properties: { status: { type: 'integer' }, message: text } } } },
        Date: { type: 'object', description: 'A date. "y" is the year; below zero is BCE, and there is no year 0. "p" is the precision.', properties: { y: { type: 'integer' }, m: { type: 'integer' }, d: { type: 'integer' }, p: { type: 'string', enum: ['day', 'month', 'year', 'circa', 'decade', 'century', 'millennium'] }, note: text, s: { type: 'integer' } } },
        Row: { type: 'object', properties: { id: text, kind: text, label: text, ar: { type: 'string', description: 'The Arabic name.' }, start: { type: 'integer' }, end: { type: 'integer' }, imp: { type: 'integer', enum: [1, 2, 3], description: '1 is the most important.' }, terms: { type: 'string', enum: ['cc0', 'credit', 'odbl'] } } },
        ClassIndex: { type: 'object', properties: { class: text, total: { type: 'integer' }, records: { type: 'array', items: ref('Row') }, shards: { type: 'array', items: { type: 'object', properties: { key: text, href: { type: 'string', format: 'uri' }, count: { type: 'integer' }, first: text, last: text } } } } },
        Connection: { type: 'object', description: 'A relation. With "inverse" it is recorded on the other record and points at this one.', properties: { to: text, label: text, type: text, inverse: { type: 'boolean' }, from: {}, role: {}, by: {}, sources: { type: 'array', items: text } } },
        Picture: { type: 'object', properties: { id: text, kind: text, title: text, notice: text, images: { type: 'array', items: { type: 'object', properties: { width: { type: 'integer' }, url: { type: 'string', format: 'uri' } } } }, file: { type: 'string', format: 'uri' }, licence: text, licence_url: { type: 'string', format: 'uri' }, credit: text, original: { type: 'string', format: 'uri' } } },
        Record: {
          type: 'object', required: ['id', 'class', 'slug', 'label', 'api', 'sources', 'licence'],
          description: 'A field that has no value is left out. The number "s" of a name, a fact or a date is a place in "sources", from 0.',
          properties: {
            id: text, class: { type: 'string', enum: classes }, slug: text, kind: text, kind_label: text, label: text, summary: text,
            names: { type: 'array', items: { type: 'object', properties: { t: text, lang: text, type: text, s: { type: 'integer' } } } },
            aliases: { type: 'array', items: text }, page: { type: 'string', format: 'uri' }, api: { type: 'string', format: 'uri' }, start: ref('Date'), end: ref('Date'),
            chapter: { type: 'object' }, reach: { type: 'object' }, geo: { type: 'object', properties: { lat: { type: 'number' }, lon: { type: 'number' } } }, within: { type: 'array', items: { type: 'object' } },
            facts: { type: 'array', items: { type: 'object', properties: { k: text, v: {}, u: text, at: text, s: { type: 'integer' } } } },
            identifiers: { type: 'object', description: 'The same thing elsewhere: Wikidata, Pleiades, GeoNames, museum numbers.' }, data: { type: 'object' },
            media: ref('Picture'), pictures: { type: 'array', items: ref('Picture') },
            article: { type: 'object', properties: { title: text, by: text, written: text, revised: text, cites: { type: 'array', items: text }, markdown: text } },
            sources: { type: 'array', items: { type: 'object', properties: { id: text, label: text, loc: text, url: text, at: text } } },
            connection_counts: { type: 'array', items: { type: 'object', properties: { type: text, inverse: { type: 'boolean' }, says: text, total: { type: 'integer' }, listed: { type: 'integer' } } } },
            connections: { type: 'array', items: ref('Connection'), description: 'All relations of the record itself, and up to 100 of each relation that points at it.' },
            licence: { type: 'object', properties: { data: text, terms: { type: 'string', enum: ['cc0', 'credit', 'odbl'] }, credit: { type: 'array', items: { type: 'object' } }, summary: text, article: text } },
          },
        },
      },
    },
  };
}
