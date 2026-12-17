import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { legacySpecGaps, specFieldOk, hasLegacyGap } from "../scripts/spec-guard.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const REQUIRED = ["status", "id", "version", "purpose", "created_at"];
const LEGACY_FILE = "aio-openbot-healthcheck-runtime-readback-2026-12-16.json";

// Mirrors the decision verify.mjs applies per required field: a missing/
// invalid field FAILs unless that exact file+field is allowlisted.
function missingRequired(spec, filename) {
  return REQUIRED.filter(
    (field) => !specFieldOk(spec, field) && !hasLegacyGap(filename, field),
  );
}

test("spec-guard: active valid spec has no missing required fields", () => {
  const spec = {
    status: "requested",
    id: "nova-spec-valida-2026-12-16",
    version: 1,
    purpose: "spec ativa valida de teste",
    created_at: "2026-12-16",
  };
  assert.deepEqual(missingRequired(spec, "nova-spec-valida-2026-12-16.json"), []);
});

test("spec-guard: active invalid spec still fails on every omitted mandatory field", () => {
  const spec = { id: "nova-spec-invalida-2026-12-16" };
  assert.deepEqual(missingRequired(spec, "nova-spec-invalida-2026-12-16.json"), [
    "status",
    "version",
    "purpose",
    "created_at",
  ]);
  // Empty strings do not satisfy the guard either.
  const blank = { status: "", id: "x", version: 1, purpose: "", created_at: "2026-12-16" };
  assert.deepEqual(missingRequired(blank, "nova-spec-invalida-2026-12-16.json"), ["status", "purpose"]);
});

test("spec-guard: historical runtime-readback legacy spec is allowlisted exactly on its 3 gaps", () => {
  const legacy = JSON.parse(
    fs.readFileSync(path.join(root, "agents", "specs", LEGACY_FILE), "utf8"),
  );
  // The historical gaps are real in the preserved file...
  for (const field of ["status", "version", "purpose"]) {
    assert.equal(specFieldOk(legacy, field), false, `${field} absent/invalid in legacy spec`);
    assert.equal(hasLegacyGap(LEGACY_FILE, field), true, `${field} allowlisted`);
  }
  // ...and the allowlist entry is exactly those three fields, no more.
  assert.deepEqual([...legacySpecGaps[LEGACY_FILE]].sort(), ["purpose", "status", "version"]);
  // id/created_at are present and valid, so they are not excused gaps.
  assert.equal(specFieldOk(legacy, "id"), true);
  assert.equal(specFieldOk(legacy, "created_at"), true);
  assert.equal(hasLegacyGap(LEGACY_FILE, "id"), false);
  assert.equal(hasLegacyGap(LEGACY_FILE, "created_at"), false);
  assert.deepEqual(missingRequired(legacy, LEGACY_FILE), []);
});

test("spec-guard: allowlist never excuses a different filename", () => {
  // Same missing fields under any other name (e.g. a new spec reusing the
  // shape) must not inherit the historical excuse.
  const spec = { id: "copia-2026-12-16", created_at: "2026-12-16" };
  assert.deepEqual(missingRequired(spec, "copia-2026-12-16.json"), ["status", "version", "purpose"]);
  assert.equal(hasLegacyGap("outra-spec.json", "status"), false);
  assert.equal(hasLegacyGap(LEGACY_FILE, "execution_target"), false);
});
