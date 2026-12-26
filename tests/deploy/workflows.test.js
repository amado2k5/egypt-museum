// The workflows, read as text: who may start them, what they may touch, and how they handle secrets. The three that
// publish are read line by line; the rules at the end hold for every workflow of the repository.
// A workflow cannot be run in a test; what a test can do is refuse a change that removes one of its protections.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { ENVIRONMENTS } from '../../tools/deploy/lib/environments.mjs';
import { PARTS } from '../../tools/deploy/smoke-parts.mjs';

const read = (name) => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8');
const WORKFLOWS = { 'deploy.yml': read('deploy.yml'), 'deploy-uat.yml': read('deploy-uat.yml'), 'media.yml': read('media.yml') };
const R2 = ['CLOUDFLARE_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];
const NEO4J = ['NEO4J_DATABASE', 'NEO4J_PASSWORD', 'NEO4J_URI', 'NEO4J_USERNAME'];
/** The secrets that each workflow may name, and must name: no more and no fewer. */
const SECRETS = {
  'deploy.yml': [...R2, 'CLOUDFLARE_API_TOKEN', 'EGYPT_INDEXNOW_KEY', ...NEO4J],
  'deploy-uat.yml': [...R2, 'CLOUDFLARE_API_TOKEN', ...NEO4J],
  'media.yml': R2,
};
const ACTIONS = {
  'actions/checkout': ['3d3c42e5aac5ba805825da76410c181273ba90b1', 'v7.0.1'],
  'actions/setup-node': ['8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce', 'v7.2.0'],
};

/** The steps of a workflow: [{ name, text, run }], where `run` is the text of the step's script. */
function stepsOf(text) {
  const body = text.slice(text.indexOf('\n    steps:\n'));
  return body.split(/\n      - name: /).slice(1).map((chunk) => {
    const name = chunk.slice(0, chunk.indexOf('\n'));
    const at = chunk.search(/\n        run: /);
    const run = at < 0 ? '' : chunk.slice(at + '\n        run: '.length).replace(/\n\n      #[\s\S]*$/, '');
    return { name, text: chunk, run };
  });
}

/** The part of a workflow before its jobs, without comment lines. */
const headOf = (text) => text.slice(0, text.indexOf('\njobs:\n')).split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');

for (const [file, text] of Object.entries(WORKFLOWS)) {
  test(`${file}: it starts by hand only`, () => {
    const on = /\non:\n([\s\S]*?)\n(?=[a-z])/.exec(text)[1];
    const events = on.split('\n').filter((line) => /^  [a-z_]+:/.test(line)).map((line) => line.trim());
    assert.deepEqual(events, ['workflow_dispatch:']);
    assert.doesNotMatch(text, /\b(schedule|push|pull_request|pull_request_target|workflow_run|workflow_call|repository_dispatch):/);
  });

  test(`${file}: its first step lets only the repository owner or an admin go on`, () => {
    const first = stepsOf(text)[0];
    assert.match(first.name, /^Only the repository owner or an admin may start this workflow/);
    // Both who started the run and who started this attempt (a re-run) are checked.
    assert.match(first.text, /ACTOR: \$\{\{ github\.actor \}\}/);
    assert.match(first.text, /TRIGGERING_ACTOR: \$\{\{ github\.triggering_actor \}\}/);
    assert.match(first.text, /OWNER: \$\{\{ github\.repository_owner \}\}/);
    assert.match(first.run, /for who in "\$ACTOR" "\$TRIGGERING_ACTOR"; do\n\s+if ! allowed "\$who"; then\n\s+echo "::error::[^\n]*\n\s+exit 1/);
    assert.match(first.run, /if \[ "\$1" = "\$OWNER" \]; then return 0; fi/);
    assert.match(first.run, /gh api "repos\/\$GH_REPO\/collaborators\/\$1\/permission" --jq \.permission 2>\/dev\/null \|\| echo unknown\)\n\s+\[ "\$perm" = "admin" \]/);
    assert.match(first.run, /^\|\n\s+set -euo pipefail/);
    // Nothing is checked out and nothing is run before that step.
    assert.doesNotMatch(first.text, /uses:/);
  });

  test(`${file}: every action is pinned to a full commit hash, with its version in a comment`, () => {
    const uses = [...text.matchAll(/uses: (\S+)@(\S+)( # (\S+))?/g)];
    assert.ok(uses.length >= 2);
    for (const [, action, ref, , version] of uses) {
      assert.match(ref, /^[0-9a-f]{40}$/, `${action} is not pinned to a commit`);
      assert.deepEqual([ref, version], ACTIONS[action], `${action} is not a known pin`);
    }
    assert.equal([...text.matchAll(/uses:/g)].length, uses.length);
  });

  test(`${file}: it has the least permissions and keeps no credential in the checkout`, () => {
    assert.match(headOf(text), /\npermissions:\n  contents: read\n\n/);
    assert.equal([...text.matchAll(/permissions:/g)].length, 1);
    assert.doesNotMatch(text, /: write\b|write-all/);
    assert.match(text, /uses: actions\/checkout@[0-9a-f]{40} # v[\d.]+\n        with:\n          persist-credentials: false/);
  });

  test(`${file}: one run at a time, and a running deploy is never cancelled`, () => {
    assert.match(headOf(text), /\nconcurrency:\n  group: \S+.*\n  cancel-in-progress: false/);
    assert.match(text, /timeout-minutes: \d+/);
  });

  test(`${file}: secrets are named, passed through env, and never printed`, () => {
    const named = [...text.matchAll(/\$\{\{\s*secrets\.([A-Za-z0-9_]+)\s*\}\}/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(named)].sort(), [...SECRETS[file]].sort());
    assert.equal([...text.matchAll(/secrets\./g)].length, named.length, 'a secret is used in an expression that is not a plain reference');
    for (const line of text.split('\n').filter((l) => l.includes('secrets.'))) {
      assert.match(line, /^          [A-Z0-9_]+: \$\{\{ secrets\.[A-Z0-9_]+ \}\}$/, `not a plain env entry: ${line.trim()}`);
    }
    for (const step of stepsOf(text)) {
      // No expression is pasted into a script: values reach a script only as environment variables.
      assert.doesNotMatch(step.run, /\$\{\{/, `${step.name}: an expression inside a script`);
      assert.doesNotMatch(step.run, /set -[a-z]*x|xtrace|printenv|\benv\b\s*$|declare -p|export -p/m, `${step.name}: the script could print its environment`);
      // The variables that hold a secret are never written out. The uses in a script are the IndexNow key and the
      // four values of the graph database: tested for presence, and handed to Wrangler as JSON on standard input.
      const uses = step.run.split('\n').filter((l) => /CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|INDEXNOW_KEY|NEO4J_|\$\{!/.test(l)).map((l) => l.trim());
      for (const line of uses) {
        assert.ok([
          'if [ -z "$INDEXNOW_KEY" ]; then',
          'echo "::warning::The secret EGYPT_INDEXNOW_KEY is not set. The Worker gets no IndexNow key, and search engines are not told of changes."',
          "node -e 'process.stdout.write(JSON.stringify({ INDEXNOW_KEY: process.env.INDEXNOW_KEY }))' \\",
          'for name in NEO4J_URI NEO4J_USERNAME NEO4J_PASSWORD NEO4J_DATABASE; do',
          'if [ -z "${!name}" ]; then echo "::error::The secret $name is not set: the graph service would have no connection."; exit 1; fi',
          "node -e 'process.stdout.write(JSON.stringify({ NEO4J_URI: process.env.NEO4J_URI, NEO4J_USERNAME: process.env.NEO4J_USERNAME, NEO4J_PASSWORD: process.env.NEO4J_PASSWORD, NEO4J_DATABASE: process.env.NEO4J_DATABASE }))' \\",
        ].includes(line), `${step.name}: ${line}`);
      }
    }
    // No account id, token or key is written in the file itself.
    assert.doesNotMatch(text, /\b[0-9a-f]{32}\b/);
  });

  test(`${file}: the tools are told the environment by name, never a bucket or an endpoint`, () => {
    assert.doesNotMatch(text, /islam-museum-search|islam-museum-uat|r2\.cloudflarestorage|--bucket|--endpoint/);
    assert.doesNotMatch(text, /curl |wget |aws s3/);
  });
}

test('deploy.yml: production is deployed only from main, checked in the first step', () => {
  const first = stepsOf(WORKFLOWS['deploy.yml'])[0];
  assert.match(first.name, /and only from main$/);
  assert.match(first.text, /REF: \$\{\{ github\.ref \}\}/);
  assert.match(first.run, /if \[ "\$REF" != "refs\/heads\/main" \]; then\n\s+echo "::error::Production is deployed only from main[^\n]*\n\s+exit 1/);
});

/** The smoke test asks for every part of the museum, with no condition: a deploy cannot end green without one of them. */
const EVERY_PART = new RegExp(`\n\\s+args\\+=\\(--media-index derived/media --parts "${PARTS.join(',')}"\\)\n\\s+node tools/deploy/smoke\\.mjs "\\$\\{args\\[@\\]\\}"$`);

test('deploy.yml: the steps come in the order of a deploy', () => {
  const steps = stepsOf(WORKFLOWS['deploy.yml']);
  assert.deepEqual(steps.map((s) => s.name), [
    'Only the repository owner or an admin may start this workflow, and only from main',
    'Check out the commit',
    'Set up Node',
    'Install the development dependencies',
    'Run the checks of the records and the sources',
    'Run the tests',
    'Build the site',
    'Run the checks of the built site',
    'Check that every media file of the index is in the bucket',
    'Check that the land under the atlas is in the bucket',
    'Check that the cleanup of islam.museum spares the folder of this museum',
    'Bundle both Workers without a deploy',
    'Publish the changed files to R2 (or print the plan)',
    "Set the graph Worker's secrets (the Neo4j connection)",
    'Deploy the graph Worker',
    "Set the site Worker's secret (the IndexNow key)",
    'Deploy the site Worker',
    'Smoke test the live site',
    'Write the deploy record to the run summary',
    'Tell IndexNow which pages changed',
  ]);
  const run = (name) => steps.find((s) => s.name === name).run.trim();
  assert.equal(run('Install the development dependencies'), 'npm ci --no-audit --no-fund');
  // The checks of the built site need the build, so they come after it; nothing is published before both pass.
  assert.equal(run('Run the checks of the records and the sources'), 'npm run check:data');
  assert.equal(run('Run the tests'), 'npm test');
  assert.equal(run('Build the site'), 'npm run build');
  assert.equal(run('Run the checks of the built site'), 'npm run check:built');
  assert.equal(run('Check that every media file of the index is in the bucket'), 'node tools/deploy/publish-media.mjs --environment production --require-complete');
  assert.match(run('Publish the changed files to R2 (or print the plan)'), /args=\(--environment production --dist dist --max-writes "\$MAX_WRITES" --min-pages 130000\)/);
  assert.match(run('Publish the changed files to R2 (or print the plan)'), /--commit "\$GITHUB_SHA" --time "\$\(date -u \+%Y-%m-%dT%H:%M:%SZ\)" --run "\$GITHUB_RUN_ID"/);
  assert.match(run('Publish the changed files to R2 (or print the plan)'), /if \[ "\$PLAN_ONLY" = "true" \]; then args\+=\(--plan-only\); fi\n\s+if \[ "\$ALLOW_DELETES" = "true" \]; then args\+=\(--allow-deletes\); fi\n\s+if \[ "\$ANNOUNCE_ALL" = "true" \]; then args\+=\(--announce-all\); fi\n\s+node tools\/deploy\/publish\.mjs "\$\{args\[@\]\}"$/);
  assert.equal(run('Check that the land under the atlas is in the bucket'), 'node tools/deploy/publish-tiles.mjs --environment production --require-complete');
  // The site Worker binds the graph Worker by name, so the graph Worker is there first, with its connection.
  assert.equal(run('Deploy the graph Worker'), `npx wrangler deploy --config ${ENVIRONMENTS.production.graphConfig}`);
  assert.match(run("Set the graph Worker's secrets (the Neo4j connection)"), /\| npx wrangler secret bulk --config workers\/graph\/wrangler\.production\.toml$/);
  assert.match(run("Set the site Worker's secret (the IndexNow key)"), /\| npx wrangler secret bulk --config workers\/site\/wrangler\.production\.toml$/);
  assert.equal(run('Deploy the site Worker'), `npx wrangler deploy --config ${ENVIRONMENTS.production.config}`);
  assert.match(run('Smoke test the live site'), /args=\(--origin https:\/\/egypt\.islam\.museum --robots allow --dist dist --wait-seconds \d+\)/);
  assert.match(run('Smoke test the live site'), EVERY_PART);
  assert.equal(run('Tell IndexNow which pages changed'), 'node tools/deploy/indexnow.mjs --paths "$RUNNER_TEMP/changed-pages.txt"');
});

test('both deploy workflows bundle the Workers of their environment before anything is published, and never skip the media', () => {
  for (const [file, env] of [['deploy.yml', 'production'], ['deploy-uat.yml', 'uat']]) {
    const steps = stepsOf(WORKFLOWS[file]);
    const step = (name) => steps.find((s) => s.name === name);
    assert.match(step('Bundle both Workers without a deploy').run, new RegExp(`for worker in graph site; do\\n\\s+npx wrangler deploy --dry-run --outdir "\\$RUNNER_TEMP/bundle-\\$worker" --config "workers/\\$worker/wrangler\\.${env}\\.toml"\\n`));
    assert.doesNotMatch(step('Bundle both Workers without a deploy').text, /secrets\./);
    assert.doesNotMatch(step('Check that every media file of the index is in the bucket').text, /\n        if:/);
    assert.equal(step('Check that the cleanup of islam.museum spares the folder of this museum').run.trim(), 'node tools/deploy/protected-folder.mjs');
  }
});

test('a plan-only run stops after the plan: nothing after the publisher runs', () => {
  for (const file of ['deploy.yml', 'deploy-uat.yml']) {
    const steps = stepsOf(WORKFLOWS[file]);
    const publish = steps.findIndex((s) => s.name.startsWith('Publish the changed files'));
    assert.ok(publish > 0);
    for (const step of steps.slice(publish + 1)) assert.match(step.text, /\n        if: \$\{\{ !inputs\.plan_only \}\}\n/, `${file}: "${step.name}" would run in a plan-only run`);
    // Before the publisher, nothing writes to Cloudflare: no step there has the API token.
    for (const step of steps.slice(0, publish + 1)) assert.doesNotMatch(step.text, /CLOUDFLARE_API_TOKEN/, `${file}: "${step.name}"`);
  }
});

test('the inputs of the deploy workflows', () => {
  for (const file of ['deploy.yml', 'deploy-uat.yml']) {
    const head = headOf(WORKFLOWS[file]);
    assert.match(head, /      plan_only:\n        description: .*\n        type: boolean\n        default: false/);
    assert.match(head, /      max_writes:\n        description: .*\n        type: string\n        default: "20000"/);
    assert.match(head, /      allow_deletes:\n        description: .*\n        type: boolean\n        default: false/);
    // Only production is announced, so only its workflow can announce every page.
    const all = file === 'deploy.yml' ? ['announce_all'] : [];
    assert.deepEqual([...head.matchAll(/^      ([a-z_]+):$/gm)].map((m) => m[1]), ['plan_only', 'max_writes', 'allow_deletes', ...all]);
  }
  assert.match(headOf(WORKFLOWS['deploy.yml']), /      announce_all:\n        description: .*\n        type: boolean\n        default: false/);
});

test('deploy-uat.yml: UAT uses its own Worker and bucket, is tested as closed, and is never announced', () => {
  const text = WORKFLOWS['deploy-uat.yml'];
  const steps = stepsOf(text);
  assert.deepEqual(steps.map((s) => s.name), [
    'Only the repository owner or an admin may start this workflow',
    'Check out the commit',
    'Set up Node',
    'Install the development dependencies',
    'Fetch the published version',
    'Run the checks of the records and the sources',
    'Run the tests',
    'Build the site',
    'Run the checks of the built site',
    'Check that every media file of the index is in the bucket',
    'Check that the land under the atlas is in the bucket',
    'Check that the cleanup of islam.museum spares the folder of this museum',
    'Bundle both Workers without a deploy',
    'Publish the changed files to R2 (or print the plan)',
    "Set the graph Worker's secrets (the Neo4j connection)",
    'Deploy the graph Worker',
    'Deploy the site Worker',
    'Smoke test the live site',
    'Write the deploy record to the run summary',
  ]);
  assert.doesNotMatch(text, /indexnow\.mjs|INDEXNOW_KEY|wrangler\.production\.toml|--environment production|https:\/\/egypt\.islam\.museum/);
  // Any branch may be deployed to UAT, and only main holds the published version: the check "addresses" needs it.
  assert.equal(steps.find((s) => s.name === 'Fetch the published version').run.trim(), 'git fetch --no-tags --depth=1 origin main:refs/remotes/origin/main');
  // The only secrets that UAT sets are the four of its own graph Worker.
  assert.deepEqual([...text.matchAll(/wrangler secret (.*)$/gm)].map((m) => m[1]), [`bulk --config ${ENVIRONMENTS.uat.graphConfig}`]);
  assert.deepEqual([...text.matchAll(/npx wrangler deploy (--config .*)$/gm)].map((m) => m[1]), [`--config ${ENVIRONMENTS.uat.graphConfig}`, `--config ${ENVIRONMENTS.uat.config}`]);
  assert.match(steps.find((s) => s.name === 'Smoke test the live site').run.trim(), EVERY_PART);
  assert.match(text, /args=\(--environment uat --dist dist --max-writes "\$MAX_WRITES" --min-pages 130000\)/);
  assert.match(text, /args=\(--origin https:\/\/uat-egypt\.islam\.museum --robots noindex --dist dist --wait-seconds \d+\)/);
  assert.match(text, /publish-media\.mjs --environment uat --require-complete/);
  assert.match(text, /publish-tiles\.mjs --environment uat --require-complete/);
});

test('deploy.yml never names UAT, and each workflow has its own queue', () => {
  assert.doesNotMatch(WORKFLOWS['deploy.yml'], /wrangler\.uat\.toml|--environment uat|uat-egypt/);
  assert.match(WORKFLOWS['deploy.yml'], /group: deploy-production\n/);
  assert.match(WORKFLOWS['deploy-uat.yml'], /group: deploy-uat\n/);
  assert.match(WORKFLOWS['media.yml'], /group: media-\$\{\{ inputs\.environment \}\}\n/);
});

test('media.yml: the inputs, the guard for production, and the two tools', () => {
  const text = WORKFLOWS['media.yml'];
  const head = headOf(text);
  assert.match(head, /      environment:\n        description: .*\n        type: choice\n        options:\n          - uat\n          - production\n        default: uat/);
  assert.match(head, /      plan_only:\n        description: .*\n        type: boolean\n        default: false/);
  assert.match(head, /      max_writes:\n        description: .*\n        type: string\n        default: "20000"/);
  const steps = stepsOf(text);
  assert.deepEqual(steps.map((s) => s.name), [
    'Only the repository owner or an admin may start this workflow; production only from main',
    'Check out the commit',
    'Set up Node',
    'Install the development dependencies',
    'Run the tests',
    'Upload the land under the atlas (or print the plan)',
    'Upload the media that the bucket does not hold (or print the plan)',
  ]);
  assert.match(steps[0].run, /production\)\n\s+if \[ "\$REF" != "refs\/heads\/main" \]; then\n\s+echo "::error::Media for production are uploaded only from main[^\n]*\n\s+exit 1/);
  // Any other word than the two environments stops the run in the first step.
  assert.match(steps[0].run, /\*\)\n\s+echo "::error::The environment is production or uat[^\n]*\n\s+exit 1/);
  const land = steps.at(-2).run;
  assert.match(land, /args=\(--environment "\$ENVIRONMENT" --list derived\/tiles\/tiles\.json --max-writes "\$MAX_WRITES"\)/);
  assert.match(land, /if \[ "\$PLAN_ONLY" = "true" \]; then args\+=\(--plan-only\); fi\n\s+node tools\/deploy\/publish-tiles\.mjs "\$\{args\[@\]\}"\n?$/);
  const upload = steps.at(-1).run;
  assert.match(upload, /args=\(--environment "\$ENVIRONMENT" --index derived\/media --max-writes "\$MAX_WRITES"\)/);
  assert.match(upload, /if \[ "\$PLAN_ONLY" = "true" \]; then args\+=\(--plan-only\); fi\n\s+node tools\/deploy\/publish-media\.mjs "\$\{args\[@\]\}"\n?$/);
  // The media workflow needs no Cloudflare API token: it only writes objects.
  assert.doesNotMatch(text, /CLOUDFLARE_API_TOKEN|EGYPT_INDEXNOW_KEY|wrangler/);
});

// ---------------------------------------------------------------------------------------------------------------
// Every workflow of the repository

const EVERY = Object.fromEntries(readdirSync(new URL('../../.github/workflows/', import.meta.url)).filter((name) => /\.ya?ml$/.test(name)).sort().map((name) => [name, read(name)]));

test('the workflows of the repository: a new one is added here with a reason', () => {
  assert.deepEqual(Object.keys(EVERY), ['cloudflare-check.yml', 'deploy-uat.yml', 'deploy.yml', 'media.yml', 'neo4j-awake.yml', 'neo4j-check.yml', 'neo4j-sync.yml', 'validate.yml']);
});

for (const [file, text] of Object.entries(EVERY)) {
  test(`${file}: pinned actions, least permissions, a queue, a time limit, and no secret in a script`, () => {
    // Every action is one of the known ones, pinned to its commit.
    for (const [, action, ref, , version] of text.matchAll(/uses: (\S+?)@(\S+)( # (\S+))?/g)) assert.deepEqual([ref, version], ACTIONS[action], `${file}: ${action}`);
    assert.equal([...text.matchAll(/uses:/g)].length, [...text.matchAll(/uses: \S+@[0-9a-f]{40} # v/g)].length);
    assert.equal([...text.matchAll(/actions\/checkout@/g)].length, [...text.matchAll(/persist-credentials: false/g)].length);
    assert.match(headOf(text), /\npermissions:\n  contents: read\n/);
    assert.equal([...text.matchAll(/^\s*permissions:/gm)].length, 1);
    assert.match(headOf(text), /\nconcurrency:\n  group: \S+/);
    assert.equal([...text.matchAll(/^    runs-on:/gm)].length, [...text.matchAll(/^    timeout-minutes: \d+$/gm)].length);
    const jobs = text.slice(text.indexOf('\njobs:\n'));
    const secret = [...text.matchAll(/^(.*)\$\{\{\s*secrets\./gm)].map((m) => m[1]);
    // A secret stands only in the env of one step: no job and no workflow holds it for every step.
    for (const line of secret) assert.match(line, /^ {10}[A-Z0-9_]+: (https:\/\/)?$/, `${file}: ${line}`);
    assert.equal(secret.length, [...jobs.matchAll(/secrets(\.[A-Za-z_]|\s*\[)/g)].length, `${file}: a secret in an expression that is not a plain reference`);
    const scripts = jobs.split(/\n      - name: /).slice(1).map((chunk) => /\n        run: ([\s\S]*?)(?=\n\n|\n {0,8}\S|$)/.exec(chunk)?.[1] ?? '').join('\n');
    assert.doesNotMatch(scripts, /\$\{\{/, `${file}: an expression inside a script`);
    assert.doesNotMatch(scripts, /set -[a-z]*x|xtrace|printenv|declare -p|export -p/);
    // No package beside a secret but the ones of the lock file.
    assert.doesNotMatch(scripts, /pip install|npm (install|i)\b|npx (?!wrangler |playwright )|(curl|wget)[^\n]*\|\s*(ba|z)?sh/);
    // No secret is an argument of a command. `test`, `echo` and `printf` are parts of the shell.
    for (const line of scripts.split('\n').filter((l) => /\$\{?!?(CLOUDFLARE|R2_|AWS_|NEO4J|INDEXNOW)/.test(l))) {
      assert.match(line.trim(), /^(if (! )?\[|printf '|report "[^"]*" "\$\(ask "accounts\/|buckets=\$\(ask )/, `${file}: ${line.trim()}`);
    }
  });

  test(`${file}: a run started by hand that holds a secret is for the owner or an admin`, () => {
    if (!/secrets\./.test(text) || !/\n  workflow_dispatch:/.test(text)) return assert.equal(file, 'validate.yml');
    const steps = stepsOf(text);
    assert.match(steps[0].name, /^Only the repository owner or an admin may start this workflow/);
    assert.doesNotMatch(steps[0].text, /secrets\./);
    assert.match(steps[0].run, /for who in "\$ACTOR" "\$TRIGGERING_ACTOR"; do\n\s+if ! allowed "\$who"; then\n\s+echo "::error::[^\n]*\n\s+exit 1/);
    // A scheduled run has no person behind it. Only the two workflows with a schedule skip the question, and only then.
    const condition = /\n        if: (.*)\n/.exec(steps[0].text)?.[1] ?? null;
    assert.equal(condition, /\n  schedule:/.test(text) ? "${{ github.event_name == 'workflow_dispatch' }}" : null);
  });
}

test('the guard of who may start a run is the same script in every workflow', () => {
  // The lines that decide, from the script of the first step: the same words everywhere.
  const decide = (text) => /allowed\(\) \{[\s\S]*?\n {10}done\n/.exec(stepsOf(text)[0].run)?.[0];
  const all = Object.entries(EVERY).filter(([, text]) => /secrets\./.test(text)).map(([file, text]) => [file, decide(text)]);
  assert.equal(all.length, 7);
  for (const [file, script] of all) assert.equal(script, all[0][1], file);
});

test('the check of the Cloudflare secrets only reads, and the token travels on standard input', () => {
  const text = EVERY['cloudflare-check.yml'];
  assert.doesNotMatch(text, /-X |--request|--data|-d '|PUT|POST|PATCH|DELETE|put-object|delete-object|wrangler/);
  assert.deepEqual([...text.matchAll(/\bcurl\b(?!,)[^\n]*/g)].map((m) => m[0]).filter((l) => !l.startsWith('curl as')), ['curl --config -']);
  assert.match(text, /printf 'silent\\nurl = "https:\/\/api\.cloudflare\.com\/client\/v4\/%s"\\nheader = "Authorization: Bearer %s"\\n' "\$1" "\$CLOUDFLARE_API_TOKEN" \| curl --config -\n/);
  // It lists only this museum's folder of the two buckets.
  assert.match(text, /aws s3api list-objects-v2 --bucket "\$bucket" --prefix egypt\/ --max-keys 1/);
});
