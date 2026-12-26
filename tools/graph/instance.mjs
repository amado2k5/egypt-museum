#!/usr/bin/env node
// Asks the AuraDB instance how it is, and keeps it awake. Two commands, one small statement each:
//
//   node tools/graph/instance.mjs check [--summary <file>]   reads: how full it is, the last sync, the last heartbeat
//   node tools/graph/instance.mjs awake [--summary <file>]   writes the heartbeat, as the graph Worker does each day
//   Environment variables: NEO4J_URI, NEO4J_USERNAME, NEO4J_PASSWORD, NEO4J_DATABASE.
//
// `check` is the workflow "Neo4j connection check", started by hand. `awake` is the workflow "Neo4j keep awake", once
// a day. A Free instance pauses after 72 hours without activity (docs/engineering/09-graph-service.md, section 9). The
// cron of a deployed graph Worker writes the heartbeat; before the first deploy there is no such Worker, and the sync
// of every Monday is too rare: a week is longer than 72 hours.
//
// Both use the museum's own client (neo4j.ts) and the statements of the graph Worker, so no package is installed beside
// the secrets, and a check that passes has asked exactly what the Worker asks. No connection value is ever printed.
import { appendFileSync, readFileSync } from 'node:fs';
import { FREE_TIER } from '../../workers/graph/src/handlers.js';
import { SAYS } from '../../workers/graph/src/neo4j.js';
import { HEALTH, HEARTBEAT, REVISION } from '../../workers/graph/src/statements.js';
import { isMain, parseArgs } from '../deploy/lib/args.mjs';
import { Neo4jClient, configFrom } from './neo4j.ts';

/** The stamp of this museum: the name in package.json, which the sync writes into the database. */
const MUSEUM = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).name;
function assertOwn(row) {
  if (row?.found === true && row.stamp !== MUSEUM) throw new Error(`neo4j: ${SAYS.otherStamp} The four NEO4J_ secrets belong to another instance. Nothing was written.`);
}

const whole = (n) => Number(n ?? 0).toLocaleString('en-US');
const share = (n, max) => `${((Number(n ?? 0) / max) * 100).toFixed(1)} %`;

/** What the instance holds, as lines of text. It reads and never writes. */
export async function check(db) {
  const [row] = (await db.run(HEALTH)).rows;
  assertOwn(row);
  return [
    'Connected: the instance answers, and the four secrets belong to it.',
    `Nodes: ${whole(row?.nodes)} (${share(row?.nodes, FREE_TIER.nodes)} of the Free limit). Relationships: ${whole(row?.rels)} (${share(row?.rels, FREE_TIER.relationships)}).`,
    row?.rev ? `Last sync: ${row.synced}, commit ${String(row.commit).slice(0, 12)}, ${whole(row.records)} records and ${whole(row.edges)} links.` : 'Last sync: none. The database is empty: start the workflow "Neo4j sync" on main with "Dry run" off.',
    ...(row?.loading ? ['A sync has begun and has not ended. If none runs now, start the workflow "Neo4j sync" again: it finishes the work.'] : []),
    row?.heartbeat ? `Last heartbeat: ${row.heartbeat}.` : 'Last heartbeat: none yet.',
  ];
}

/** Writes the heartbeat: one node, one property, the same one every day. */
export async function awake(db, now = Date.now) {
  assertOwn((await db.run(REVISION)).rows[0]);
  const at = new Date(now()).toISOString();
  const [row] = (await db.run(HEARTBEAT, { at })).rows;
  if (row?.at !== at) throw new Error('neo4j: the heartbeat was sent and is not in the database');
  return [`The heartbeat is written: ${at}. The 72 hours of the Free instance begin again.`];
}

const COMMANDS = { check, awake };
const RESTING = 'A Free instance pauses after 72 hours without activity: open the Aura console (console.neo4j.io), look at the state of the instance, resume it when it is paused, wait until it runs, and start this workflow again. An instance that stays paused for more than 30 days is deleted. See docs/engineering/09-graph-service.md, section 9.';

/** The command line. Returns the exit code. `fetch` and `sleep` are replaced in tests. */
export async function main(argv, { env = process.env, log = console.log, fetch: send = undefined, sleep = undefined } = {}) {
  const [command, ...rest] = argv;
  if (!Object.hasOwn(COMMANDS, command ?? '')) throw Object.assign(new Error('the command is "check" or "awake"'), { usage: true });
  const options = parseArgs(rest, { values: ['summary'] });
  const note = (lines) => { if (options.summary) appendFileSync(options.summary, `### Neo4j: ${command}\n\n${lines.map((line) => `- ${line}`).join('\n')}\n`); };
  try {
    const db = new Neo4jClient(configFrom(env), { timeoutMs: 30_000, ...(send ? { fetch: send } : {}), ...(sleep ? { sleep } : {}) });
    const lines = await COMMANDS[command](db);
    for (const line of lines) log(line);
    note(lines);
    return 0;
  } catch (error) {
    // The messages of neo4j.ts are free of every connection value. Any other error is named by its kind only.
    const said = /^neo4j: /.test(error.message) ? error.message : `the check failed (${error.name})`;
    // A refused login, a missing secret or a wrong name of the database (a ClientError) is not a pause.
    const lines = /not set|refused the credentials|NEO4J_|Neo\.ClientError/.test(said) ? [said] : [said, RESTING];
    log(`::error::${lines.join(' ')}`);
    note([`**Failed.** ${lines.join(' ')}`]);
    return 1;
  }
}

if (isMain(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.usage ? `${error.message}\nusage: node tools/graph/instance.mjs <check|awake> [--summary <file>]` : error.message);
    process.exitCode = 2;
  }
}
