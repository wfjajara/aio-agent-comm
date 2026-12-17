import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORCA_SPEC = "agents/specs/e2e-orca-local-readonly.json";
const OPENBOT_SPEC = "agents/specs/e2e-openbot-direct-readonly.json";

function run(cmd, args, cwd, env = {}) {
  return spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

function mustRun(cmd, args, cwd, env = {}) {
  const r = run(cmd, args, cwd, env);
  assert.equal(r.status, 0, `${cmd} ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  return r;
}

function copyScript(repo, name) {
  fs.mkdirSync(path.join(repo, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(repoRoot, "scripts", name), path.join(repo, "scripts", name));
}

// Controlled end-to-end homologation in an isolated temporary git repo with
// a bare origin remote. No production spec, claim, result or remote is touched.
test("E2E channel routing: synthetic ORCA_LOCAL is skipped/blocked; OPENBOT_DIRECT completes canal 1", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-routing-e2e-"));
  const repo = path.join(tmp, "repo");
  const originUrl = pathToFileURL(path.join(tmp, "origin.git")).href;
  try {
    fs.mkdirSync(path.join(repo, "agents", "specs"), { recursive: true });
    fs.mkdirSync(path.join(repo, "results", "claims"), { recursive: true });
    for (const script of [
      "claim-spec.mjs",
      "dispatch-claim.mjs",
      "status-lib.mjs",
      "watch-bridge.mjs",
      "openai-bridge.mjs",
      "append-status.mjs",
    ]) {
      copyScript(repo, script);
    }
    fs.copyFileSync(
      path.join(repoRoot, "test", "fixtures", "e2e-orca-local-readonly.json"),
      path.join(repo, ORCA_SPEC),
    );
    fs.copyFileSync(
      path.join(repoRoot, "test", "fixtures", "e2e-openbot-direct-readonly.json"),
      path.join(repo, OPENBOT_SPEC),
    );
    fs.writeFileSync(
      path.join(repo, "results", "STATUS.md"),
      "| spec_id | spec_path | spec_sha8 | status | files | finished_at |\n| --- | --- | --- | --- | --- | --- |\n",
      "utf8",
    );

    mustRun("git", ["init", "-b", "main"], repo);
    mustRun("git", ["config", "user.name", "Bridge E2E"], repo);
    mustRun("git", ["config", "user.email", "bridge-e2e@example.invalid"], repo);
    mustRun("git", ["add", "."], repo);
    mustRun("git", ["commit", "-m", "test: synthetic channel routing fixtures"], repo);
    mustRun("git", ["init", "--bare", path.join(tmp, "origin.git")], tmp);
    mustRun("git", ["remote", "add", "origin", originUrl], repo);
    mustRun("git", ["push", "-u", "origin", "main"], repo);
    mustRun("git", ["fetch", "origin"], repo);

    // 1) Canal 1 watcher sees only OPENBOT_DIRECT pending; ORCA_LOCAL is skipped.
    const watch1 = mustRun(
      process.execPath,
      ["scripts/watch-bridge.mjs", "--dry-run"],
      repo,
      { BRIDGE_WATCH_LOG: path.join(tmp, "watch.log") },
    );
    assert.match(watch1.stdout, /pending=1/);
    assert.match(watch1.stdout, new RegExp(OPENBOT_SPEC.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.doesNotMatch(watch1.stdout, /e2e-orca-local-readonly/);

    // 2) Canal 1 claim ledger refuses ORCA_LOCAL (exit 4) and accepts OPENBOT_DIRECT routing.
    const refuse = run(
      process.execPath,
      ["scripts/claim-spec.mjs", "--spec-path", ORCA_SPEC, "--producer", "gpt-spec-watch", "--dry-run"],
      repo,
      { CLAIM_ALLOW_ORCA_LOCAL: "" },
    );
    assert.equal(refuse.status, 4, `stderr=${refuse.stderr}`);
    assert.match(refuse.stderr, /blocked-orca-local/);
    const allow = run(
      process.execPath,
      ["scripts/claim-spec.mjs", "--spec-path", OPENBOT_SPEC, "--producer", "gpt-spec-watch", "--dry-run"],
      repo,
    );
    assert.equal(allow.status, 0, `stderr=${allow.stderr}`);
    assert.match(allow.stdout, /CLAIM_SPEC dry-run ok/);

    // 3) Local fallback dispatcher classifies ORCA_LOCAL as blocked and labels its own queue unambiguously.
    const dispatch1 = run(process.execPath, ["scripts/dispatch-claim.mjs", "--dry-run"], repo);
    assert.equal(dispatch1.status, 0, `stderr=${dispatch1.stderr}`);
    assert.match(dispatch1.stdout, /queue_local_orca_dispatch=0/);
    assert.match(dispatch1.stdout, /queue_openbot_direct=1/);
    assert.match(dispatch1.stdout, /queue_blocked=1/);

    // 4) Canal 1 complete path for OPENBOT_DIRECT: real claim commit+push,
    //    result pair + STATUS row via helper, commit+push, watcher closes pending.
    const shaLine = mustRun("git", ["log", "-1", "--format=%H", "--", OPENBOT_SPEC], repo).stdout.trim();
    const sha8 = shaLine.slice(0, 8);
    const claim = mustRun(
      process.execPath,
      ["scripts/claim-spec.mjs", "--spec-path", OPENBOT_SPEC, "--producer", "gpt-spec-watch"],
      repo,
    );
    assert.match(claim.stdout, /CLAIM_SPEC ok claimed/);
    const claimFile = `results/claims/e2e-openbot-direct-readonly-${sha8}.json`;
    assert.ok(fs.existsSync(path.join(repo, claimFile)), "claim file exists");

    const resultJson = `results/e2e-openbot-direct-readonly-${sha8}.json`;
    const resultMd = `results/e2e-openbot-direct-readonly-${sha8}.md`;
    fs.writeFileSync(
      path.join(repo, resultJson),
      JSON.stringify({
        schema: "gpt-openbot-bridge/result@1",
        spec_id: "e2e-openbot-direct-readonly-synthetic-2026-12-16",
        spec_path: OPENBOT_SPEC,
        spec_sha: shaLine,
        status: "done",
        summary: "Synthetic E2E homologation result (canal 1).",
        finished_at: "2026-12-16T00:00:00Z",
      }, null, 2) + "\n",
      "utf8",
    );
    fs.writeFileSync(path.join(repo, resultMd), "# Synthetic E2E result\n", "utf8");
    const append = mustRun(
      process.execPath,
      ["scripts/append-status.mjs", "--spec-path", OPENBOT_SPEC, "--status", "done", "--files", `${resultJson},${resultMd}`],
      repo,
    );
    assert.match(append.stdout, /APPEND_STATUS ok/);
    mustRun("git", ["add", claimFile, resultJson, resultMd, "results/STATUS.md"], repo);
    mustRun("git", ["commit", "-m", `feat(results): e2e-openbot-direct-readonly ${sha8}`], repo);
    mustRun("git", ["push", "origin", "main"], repo);

    const watch2 = mustRun(
      process.execPath,
      ["scripts/watch-bridge.mjs", "--dry-run"],
      repo,
      { BRIDGE_WATCH_LOG: path.join(tmp, "watch2.log") },
    );
    assert.match(watch2.stdout, /pending=0/);
    const dispatch2 = run(process.execPath, ["scripts/dispatch-claim.mjs", "--dry-run"], repo);
    assert.equal(dispatch2.status, 0, `stderr=${dispatch2.stderr}`);
    assert.match(dispatch2.stdout, /queue_openbot_direct=0/);
    assert.match(dispatch2.stdout, /queue_blocked=1/);
  } finally {
    try {
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // best effort cleanup on Windows file locks
    }
  }
});
