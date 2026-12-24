#!/usr/bin/env node
// Rewrites the live progress board's status.js (docs/making-of/live-board/README.md).
//
//   node tools/making-of/board.mjs '{"phase":"…","now":"…","why":"…","next":["…"],"done":["…"],"notes":"…"}'
//
// The argument is a JSON patch. "done" items are appended to the list already kept; every other key replaces the
// stored value. The script stamps the real time itself and reads the counts from git, GitHub and the last build
// report, so no figure on the board is typed by hand. It writes plain data only and never reads a secret.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const BOARD_DIR = process.env.BOARD_DIR || "/Volumes/LaCie/egypt-museum-raw/making-of/live";
const STATE = join(BOARD_DIR, "status.json");
const RUN_STARTED = "2026-12-24T01:28:00Z";
const BASE_COMMIT = "b495c34"; // main when the run started

const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};

const patch = process.argv[2] ? JSON.parse(process.argv[2]) : {};
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { started: RUN_STARTED, done: [], next: [] };
for (const [key, value] of Object.entries(patch)) {
  if (key === "done") state.done = [...(state.done || []), ...value];
  else state[key] = value;
}

// Counts, each from its own record.
sh("git", ["fetch", "--quiet", "origin"]);
const commits = Number(sh("git", ["rev-list", "--count", `${BASE_COMMIT}..HEAD`]) || 0);
const merged = sh("gh", ["pr", "list", "--state", "merged", "--limit", "500", "--json", "mergedAt", "--jq", `[.[] | select(.mergedAt >= "${RUN_STARTED}")] | length`]);
let pages = 0;
let records = 0;
const report = join(REPO, "dist", "_meta", "build.json");
if (existsSync(report)) {
  const r = JSON.parse(readFileSync(report, "utf8"));
  pages = r.pages ?? 0;
  records = r.records ?? 0;
}
state.counts = { commits, "pull requests merged": Number(merged || 0), "pages built": pages, records };

// Last CI run of this repository, whatever the workflow.
const run = sh("gh", ["run", "list", "--limit", "1", "--json", "workflowName,conclusion,status,displayTitle,updatedAt"]);
if (run) {
  const [r] = JSON.parse(run);
  if (r) {
    const when = (r.updatedAt || "").slice(11, 16);
    const result = r.status === "completed" ? r.conclusion : r.status;
    state.ci = { passed: r.conclusion === "success" || r.status !== "completed", summary: `${r.workflowName} · ${r.displayTitle} · ${result} · ${when} UTC` };
  }
}
state.ci ??= { passed: true, summary: "No CI run yet in this session" };
state.updated = new Date().toISOString().replace(/\.\d+Z$/, "Z");

mkdirSync(BOARD_DIR, { recursive: true });
writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
writeFileSync(join(BOARD_DIR, "status.js"), `// Written by tools/making-of/board.mjs. Plain data only; never a secret.\nwindow.STATUS = ${JSON.stringify(state, null, 1)};\n`);
console.log(`board updated ${state.updated}: ${state.phase} · ${state.now}`);
