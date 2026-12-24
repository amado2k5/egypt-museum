// The three deploy workflows, read as text: who may start them, what they may touch, and how they handle secrets.
// A workflow cannot be run in a test; what a test can do is refuse a change that removes one of its protections.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ENVIRONMENTS } from '../../tools/deploy/lib/environments.mjs';

const read = (name) => readFileSync(new URL(`../../.github/workflows/${name}`, import.meta.url), 'utf8');
const WORKFLOWS = { 'deploy.yml': read('deploy.yml'), 'deploy-uat.yml': read('deploy-uat.yml'), 'media.yml': read('media.yml') };
const SECRETS = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'EGYPT_INDEXNOW_KEY'];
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
    for (const name of named) assert.ok(SECRETS.includes(name), `unknown secret ${name}`);
    assert.equal([...text.matchAll(/secrets\./g)].length, named.length, 'a secret is used in an expression that is not a plain reference');
    for (const line of text.split('\n').filter((l) => l.includes('secrets.'))) {
      assert.match(line, /^          [A-Z0-9_]+: \$\{\{ secrets\.[A-Z0-9_]+ \}\}$/, `not a plain env entry: ${line.trim()}`);
    }
    for (const step of stepsOf(text)) {
      // No expression is pasted into a script: values reach a script only as environment variables.
      assert.doesNotMatch(step.run, /\$\{\{/, `${step.name}: an expression inside a script`);
      assert.doesNotMatch(step.run, /set -[a-z]*x|xtrace|printenv|\benv\b\s*$|declare -p|export -p/m, `${step.name}: the script could print its environment`);
      // The variables that hold a secret are never written out. The one use in a script is the IndexNow key:
      // tested for presence, and handed to Wrangler as JSON on standard input.
      const uses = step.run.split('\n').filter((l) => /CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|INDEXNOW_KEY/.test(l)).map((l) => l.trim());
      for (const line of uses) {
        assert.ok([
          'if [ -z "$INDEXNOW_KEY" ]; then',
          'echo "::warning::The secret EGYPT_INDEXNOW_KEY is not set. The Worker gets no IndexNow key, and search engines are not told of changes."',
          "node -e 'process.stdout.write(JSON.stringify({ INDEXNOW_KEY: process.env.INDEXNOW_KEY }))' \\",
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
    'Publish the changed files to R2 (or print the plan)',
    "Set the Worker's secret (the IndexNow key)",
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
  assert.match(run('Publish the changed files to R2 (or print the plan)'), /args=\(--environment production --dist dist --max-writes "\$MAX_WRITES"\)/);
  assert.match(run('Publish the changed files to R2 (or print the plan)'), /--commit "\$GITHUB_SHA" --time "\$\(date -u \+%Y-%m-%dT%H:%M:%SZ\)" --run "\$GITHUB_RUN_ID"/);
  assert.match(run('Publish the changed files to R2 (or print the plan)'), /if \[ "\$PLAN_ONLY" = "true" \]; then args\+=\(--plan-only\); fi\n\s+if \[ "\$ALLOW_DELETES" = "true" \]; then args\+=\(--allow-deletes\); fi\n\s+node tools\/deploy\/publish\.mjs "\$\{args\[@\]\}"$/);
  assert.match(run("Set the Worker's secret (the IndexNow key)"), /\| npx wrangler secret bulk --config workers\/site\/wrangler\.production\.toml$/);
  assert.equal(run('Deploy the site Worker'), `npx wrangler deploy --config ${ENVIRONMENTS.production.config}`);
  assert.match(run('Smoke test the live site'), /args=\(--origin https:\/\/egypt\.islam\.museum --robots allow --dist dist --wait-seconds \d+\)/);
  assert.equal(run('Tell IndexNow which pages changed'), 'node tools/deploy/indexnow.mjs --paths "$RUNNER_TEMP/changed-pages.txt"');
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
    assert.deepEqual([...head.matchAll(/^      ([a-z_]+):$/gm)].map((m) => m[1]), ['plan_only', 'max_writes', 'allow_deletes']);
  }
});

test('deploy-uat.yml: UAT uses its own Worker and bucket, is tested as closed, and is never announced', () => {
  const text = WORKFLOWS['deploy-uat.yml'];
  const steps = stepsOf(text);
  assert.deepEqual(steps.map((s) => s.name), [
    'Only the repository owner or an admin may start this workflow',
    'Check out the commit',
    'Set up Node',
    'Install the development dependencies',
    'Run the checks of the records and the sources',
    'Run the tests',
    'Build the site',
    'Run the checks of the built site',
    'Check that every media file of the index is in the bucket',
    'Publish the changed files to R2 (or print the plan)',
    'Deploy the site Worker',
    'Smoke test the live site',
    'Write the deploy record to the run summary',
  ]);
  assert.doesNotMatch(text, /indexnow\.mjs|EGYPT_INDEXNOW_KEY|secret bulk|wrangler\.production\.toml|--environment production|https:\/\/egypt\.islam\.museum/);
  assert.match(text, /npx wrangler deploy --config workers\/site\/wrangler\.uat\.toml/);
  assert.match(text, /args=\(--environment uat --dist dist --max-writes "\$MAX_WRITES"\)/);
  assert.match(text, /args=\(--origin https:\/\/uat-egypt\.islam\.museum --robots noindex --dist dist --wait-seconds \d+\)/);
  assert.match(text, /publish-media\.mjs --environment uat --require-complete/);
});

test('deploy.yml never names UAT, and each workflow has its own queue', () => {
  assert.doesNotMatch(WORKFLOWS['deploy.yml'], /wrangler\.uat\.toml|--environment uat|uat-egypt/);
  assert.match(WORKFLOWS['deploy.yml'], /group: deploy-production\n/);
  assert.match(WORKFLOWS['deploy-uat.yml'], /group: deploy-uat\n/);
  assert.match(WORKFLOWS['media.yml'], /group: media-\$\{\{ inputs\.environment \}\}\n/);
});

test('media.yml: the inputs, the guard for production, and one tool', () => {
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
    'Upload the media that the bucket does not hold (or print the plan)',
  ]);
  assert.match(steps[0].run, /production\)\n\s+if \[ "\$REF" != "refs\/heads\/main" \]; then\n\s+echo "::error::Media for production are uploaded only from main[^\n]*\n\s+exit 1/);
  // Any other word than the two environments stops the run in the first step.
  assert.match(steps[0].run, /\*\)\n\s+echo "::error::The environment is production or uat[^\n]*\n\s+exit 1/);
  const upload = steps.at(-1).run;
  assert.match(upload, /args=\(--environment "\$ENVIRONMENT" --index derived\/media --max-writes "\$MAX_WRITES"\)/);
  assert.match(upload, /if \[ "\$PLAN_ONLY" = "true" \]; then args\+=\(--plan-only\); fi\n\s+node tools\/deploy\/publish-media\.mjs "\$\{args\[@\]\}"\n?$/);
  // The media workflow needs no Cloudflare API token: it only writes objects.
  assert.doesNotMatch(text, /CLOUDFLARE_API_TOKEN|EGYPT_INDEXNOW_KEY|wrangler/);
});
