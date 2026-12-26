// The sync workflow: its triggers, its permissions, its pinned actions, where the secrets go, and the decision
// whether a run writes. The decision is the shell script of the workflow itself, run here with a stand-in for
// `node` that prints the arguments it was given. Nothing here starts a workflow or reaches a database.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SECRET_NAMES } from '../tools/graph/neo4j.ts';
import { LOAD_LIMIT, projectData } from '../tools/graph/project.ts';
import { parseArgs } from '../tools/graph/sync.ts';
import { ROOT } from '../tools/ingest/lib/paths.ts';

const workflow = readFileSync(join(ROOT, '.github', 'workflows', 'neo4j-sync.yml'), 'utf8');
const validate = readFileSync(join(ROOT, '.github', 'workflows', 'validate.yml'), 'utf8');
const uses = (text: string): string[] => [...text.matchAll(/^\s*uses:\s*(\S+)/gm)].map((m) => m[1]);
/** The shell script of a step, without its indent. The workflow has three scripts: who may start it, main only, and the sync. */
const scriptOf = (step: string): string => {
  const lines = workflow.split('\n');
  assert.equal(lines.filter((line) => /^ {8}run: /.test(line)).length, 3, 'the workflow has three scripts');
  const at = lines.indexOf(`      - name: ${step}`);
  assert.ok(at > 0, `the workflow has the step "${step}"`);
  const start = lines.findIndex((line, i) => i > at && /^ {8}run: \|$/.test(line));
  const next = lines.findIndex((line, i) => i > at && /^ {6}- name: /.test(line));
  assert.ok(start > at && (next < 0 || start < next), `the step "${step}" has a script`);
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== '' && !line.startsWith(' '.repeat(10))) break;
    body.push(line.slice(10));
  }
  return body.join('\n');
};
const script = scriptOf('Sync');
const minNodes = Number(/^\s*MIN_NODES: '(\d+)'$/m.exec(workflow)?.[1]);

test('the sync workflow starts by hand as a dry run, and every Monday', () => {
  assert.match(workflow, /^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}dry_run:\n(?: {8}.*\n)*? {8}type: boolean\n {8}default: true\n/m);
  assert.match(workflow, / {6}allow_large_delete:\n(?: {8}.*\n)*? {8}type: boolean\n {8}default: false\n/);
  // Minute, hour, any day, any month, Monday.
  assert.match(workflow, /^ {2}schedule:\n(?: {4}#.*\n)? {4}- cron: '\d{1,2} \d{1,2} \* \* 1'$/m);
  assert.ok(!/^\s*(push|pull_request|pull_request_target|workflow_run|repository_dispatch):/m.test(workflow), 'no other trigger');
});

test('the sync workflow may read the repository and nothing else, and its actions are the pinned ones of Validate', () => {
  assert.equal([...workflow.matchAll(/^permissions:\n((?: {2}.*\n)+)/gm)].map((m) => m[1]).join('|'), '  contents: read\n');
  assert.ok(!/^[ \t]+permissions:/m.test(workflow), 'no job widens the permissions');
  const pinned = uses(workflow);
  assert.equal(pinned.length, 2);
  for (const action of pinned) {
    assert.match(action, /^actions\/(checkout|setup-node)@[0-9a-f]{40}$/);
    assert.ok(uses(validate).includes(action), `${action} is not the hash that validate.yml uses`);
  }
  assert.match(workflow, /persist-credentials: false/);
  // Nothing is installed in the job that holds the secrets.
  assert.ok(!/npm (ci|install|i)\b|npx |pip install|curl |wget /.test(workflow));
  assert.match(workflow, /^concurrency:\n {2}group: neo4j-sync\n {2}cancel-in-progress: false$/m);
});

test('by hand, only the owner or an admin starts the sync; the schedule needs nobody', (t) => {
  const first = workflow.slice(workflow.indexOf('    steps:\n'));
  assert.match(first, /^ {4}steps:\n(?: {6}#.*\n)* {6}- name: Only the repository owner or an admin may start this workflow by hand\n {8}if: \$\{\{ github\.event_name == 'workflow_dispatch' \}\}\n/);
  const dir = mkdtempSync(join(tmpdir(), 'graph-guard-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // A stand-in for `gh`: it knows two people besides the owner.
  writeFileSync(join(dir, 'gh'), '#!/bin/sh\ncase "$2" in\n  repos/o/r/collaborators/an-admin/permission) echo admin ;;\n  repos/o/r/collaborators/a-writer/permission) echo write ;;\n  *) exit 1 ;;\nesac\n');
  chmodSync(join(dir, 'gh'), 0o755);
  writeFileSync(join(dir, 'guard.sh'), scriptOf('Only the repository owner or an admin may start this workflow by hand'));
  const run = (actor: string, again = actor) => spawnSync('bash', ['-e', join(dir, 'guard.sh')], {
    encoding: 'utf8', env: { PATH: `${dir}:/usr/bin:/bin`, OWNER: 'owner', GH_REPO: 'o/r', ACTOR: actor, TRIGGERING_ACTOR: again },
  });
  assert.equal(run('owner').status, 0);
  assert.equal(run('an-admin').status, 0);
  for (const [actor, again] of [['a-writer', 'a-writer'], ['stranger', 'stranger'], ['owner', 'a-writer'], ['a-writer', 'owner'], ['', '']]) {
    const r = run(actor, again);
    assert.equal(r.status, 1, `${actor}, then ${again}`);
    assert.match(r.stdout, /::error::.* may not start this workflow/);
  }
});

test('the four secrets reach one step through its environment and are never written into a script', () => {
  const found = [...workflow.matchAll(/\$\{\{\s*secrets\.([A-Z0-9_]+)\s*\}\}/g)].map((m) => m[1]);
  assert.deepEqual(found, [...SECRET_NAMES]);
  for (const name of SECRET_NAMES) {
    assert.match(workflow, new RegExp(`^ {10}${name}: \\$\\{\\{ secrets\\.${name} \\}\\}$`, 'm'), `${name} is a line of an env block`);
  }
  // The script uses no expression of the workflow and names no secret: it cannot print one.
  assert.ok(!script.includes('${{'), 'an expression is written into the script');
  assert.ok(!/NEO4J|secrets\./.test(script));
  assert.ok(!/set -x|printenv|\benv\b/.test(script));
  assert.match(script, /node tools\/graph\/sync\.ts "\$\{args\[@\]\}"\n?$/);
  assert.match(script, /--summary "\$GITHUB_STEP_SUMMARY"/);
});

test('only a scheduled run, or a run started by hand on main with the box cleared, writes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'graph-workflow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // A stand-in for `node`: it prints its arguments and runs nothing.
  writeFileSync(join(dir, 'node'), '#!/bin/sh\nprintf "ARGS"; for a in "$@"; do printf " %s" "$a"; done; printf "\\n"\n');
  chmodSync(join(dir, 'node'), 0o755);
  writeFileSync(join(dir, 'step.sh'), script);
  const run = (event: string, dryRun: string, allow: string, ref = 'refs/heads/main') => {
    const r = spawnSync('bash', ['-e', join(dir, 'step.sh')], {
      encoding: 'utf8',
      env: { PATH: `${dir}:/usr/bin:/bin`, EVENT: event, DRY_RUN: dryRun, ALLOW_LARGE_DELETE: allow, GITHUB_REF: ref, GITHUB_STEP_SUMMARY: '/summary.md', MIN_NODES: String(minNodes) },
    });
    const args = /^ARGS (.*)$/m.exec(r.stdout)?.[1] ?? null;
    return { status: r.status, args, out: r.stdout + r.stderr };
  };
  const base = `tools/graph/sync.ts --min-nodes ${minNodes} --summary /summary.md`;

  // The schedule writes, and it may not do the first load. The inputs do not exist for it.
  assert.deepEqual([run('schedule', '', '').status, run('schedule', '', '').args], [0, `${base} --no-first-load`]);
  assert.equal(run('schedule', 'true', 'true').args, `${base} --no-first-load`);
  // Started by hand: a dry run unless the box is cleared.
  assert.equal(run('workflow_dispatch', 'true', 'false').args, `${base} --dry-run`);
  assert.equal(run('workflow_dispatch', 'true', 'true').args, `${base} --allow-large-delete --dry-run`);
  assert.equal(run('workflow_dispatch', 'false', 'false').args, base);
  assert.equal(run('workflow_dispatch', 'false', 'true').args, `${base} --allow-large-delete`);
  // Anything that is not a clear "false" is a dry run.
  for (const value of ['', 'False', 'no', '0', 'true ']) assert.equal(run('workflow_dispatch', value, 'false').args, `${base} --dry-run`, JSON.stringify(value));
  for (const event of ['push', 'pull_request', '']) assert.equal(run(event, 'false', 'true').args, `${base} --dry-run`, event);
  // No run gets the secrets on another branch: a step of its own stops it before the checkout. The script refuses a write too.
  assert.match(workflow, / {6}- name: The secrets of the database are for main only\n {8}if: \$\{\{ github\.ref != 'refs\/heads\/main' \}\}\n {8}run: \|\n[\s\S]*? {10}exit 1\n\n {6}- name: Check out the commit\n/);
  const branch = run('workflow_dispatch', 'false', 'false', 'refs/heads/set-graph-service');
  assert.deepEqual([branch.status, branch.args], [1, null]);
  assert.match(branch.out, /::error::A sync that writes runs on main only/);
  assert.equal(run('workflow_dispatch', 'true', 'false', 'refs/heads/set-graph-service').args, `${base} --dry-run`);
  assert.equal(run('schedule', '', '', 'refs/heads/other').status, 1);
  // Every list of arguments that the script can make is one that the sync accepts.
  for (const args of [`${base} --no-first-load`, `${base} --dry-run`, `${base} --allow-large-delete --dry-run`, base, `${base} --allow-large-delete`]) {
    assert.doesNotThrow(() => parseArgs(args.split(' ').slice(1)), args);
  }
});

test('the records in git make a projection that the sync accepts', () => {
  const p = projectData();
  assert.ok(Number.isInteger(minNodes) && minNodes > 0);
  assert.ok(p.nodes.length >= minNodes, `the projection has ${p.nodes.length} nodes; the workflow refuses fewer than ${minNodes}`);
  assert.ok(p.nodes.length <= LOAD_LIMIT.nodes && p.rels.length <= LOAD_LIMIT.rels);
  const ids = new Set(p.nodes.map((n) => n.id));
  assert.equal(ids.size, p.nodes.length);
  assert.equal(new Set(p.rels.map((r) => r.key)).size, p.rels.length);
  assert.ok(p.rels.every((r) => ids.has(r.a) && ids.has(r.b)));
  assert.match(p.rev, /^[0-9a-f]{16}$/);
});
