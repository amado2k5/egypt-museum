// The schema of the museum's Neo4j projection (docs/engineering/09-graph-service.md).
//
// The database is a read projection of the graph in git. Only tools/graph/sync.ts writes to it. Every statement
// here can run again without harm (IF NOT EXISTS). One statement ends at each semicolon. The sync applies them all
// before it writes anything else.
//
// Labels
//   :Record            every loaded record; `id` is its `class/slug`
//   :Person :Place …   the class of the record, beside :Record
//   :Meta              two bookkeeping nodes: `sync` (what the database holds) and `heartbeat` (the daily write)
//
// Relationships
//   One type for each predicate of schema/predicates.json, in capitals (LOCATED_IN, SUCCESSOR_OF, …). An edge is
//   written once, in the direction that git gives it. A query reads it in both directions.

CREATE CONSTRAINT record_id IF NOT EXISTS FOR (n:Record) REQUIRE n.id IS UNIQUE;
CREATE CONSTRAINT meta_id IF NOT EXISTS FOR (n:Meta) REQUIRE n.id IS UNIQUE;

// The search compares the folded label (`key`): "starts with" uses the range index, "contains" the text index.
CREATE INDEX record_key IF NOT EXISTS FOR (n:Record) ON (n.key);
CREATE TEXT INDEX record_key_text IF NOT EXISTS FOR (n:Record) ON (n.key);
