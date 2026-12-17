import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function git(args, cwd) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout;
}

function makeTempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-dispatch-test-"));
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(dir, "agents", "specs"), { recursive: true });
  fs.mkdirSync(path.join(dir, "results"), { recursive: true });
  for (const name of ["dispatch-claim.mjs", "status-lib.mjs", "claim-spec.mjs"]) {
    fs.copyFileSync(path.join(repoRoot, "scripts", name), path.join(dir, "scripts", name));
  }
  fs.writeFileSync(
    path.join(dir, "results", "STATUS.md"),
    "| spec_id | spec_path | spec_sha8 | status | files | finished_at |\n| --- | --- | --- | --- | --- | --- |\n",
    "utf8",
  );
  const specs = {
    "orca-local.json": { id: "orca-local-test", execution_target: "ORCA_LOCAL" },
    "no-target.json": { id: "no-target-test", purpose: "legacy unrouted spec" },
    "openbot-direct.json": { id: "openbot-direct-test", execution_target: "OPENBOT_DIRECT" },
  };
  for (const [name, data] of Object.entries(specs)) {
    fs.writeFileSync(path.join(dir, "agents", "specs", name), JSON.stringify(data, null, 2) + "\n", "utf8");
  }
  git(["init", "-b", "main"], dir);
  git(["config", "user.name", "Dispatch Test"], dir);
  git(["config", "user.email", "dispatch-test@example.invalid"], dir);
  git(["add", "."], dir);
  git(["commit", "-m", "test: dispatch routing fixtures"], dir);
  return dir;
}

test("dispatch-claim blocks ORCA_LOCAL execution_target (G5)", async () => {
  const dir = makeTempRepo();
  try {
    const mod = await import(pathToFileURL(path.join(dir, "scripts", "dispatch-claim.mjs")).href);
    const { blocked, openbotDirect, localOrcaDispatch } = mod.collectPending({ fetch: false });
    const orcaLocal = blocked.find((b) => b.reason === "orca-local-only-aio-agent-bridge");
    assert.ok(orcaLocal, "expected at least one ORCA_LOCAL spec in blocked");
    assert.equal(localOrcaDispatch.length, 0, "no ORCA_LOCAL spec may enter the local canal-1 queue");
    assert.equal(openbotDirect.length, 1, "OPENBOT_DIRECT remains in the explicit canal-1 list");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test("dispatch-claim blocks specs without explicit destination", async () => {
  const dir = makeTempRepo();
  try {
    const mod = await import(pathToFileURL(path.join(dir, "scripts", "dispatch-claim.mjs")).href);
    const { blocked, localOrcaDispatch } = mod.collectPending({ fetch: false });
    const noTarget = blocked.find((b) => b.reason === "no-explicit-destination-route-to-canal-2");
    assert.ok(noTarget, "expected at least one unrouted spec in blocked");
    assert.equal(localOrcaDispatch.length, 0, "no unrouted spec may enter the local canal-1 queue");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test("dispatch-claim dry-run summary uses the unambiguous local queue name", () => {
  const dir = makeTempRepo();
  try {
    const run = spawnSync(process.execPath, [path.join(dir, "scripts", "dispatch-claim.mjs"), "--dry-run"], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.equal(run.status, 0, `stderr=${run.stderr}`);
    assert.match(run.stdout, /queue_local_orca_dispatch=0/);
    assert.match(run.stdout, /queue_openbot_direct=1/);
    assert.match(run.stdout, /queue_blocked=2/);
    assert.doesNotMatch(run.stdout, /\bqueue_orca=/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
