import test from "node:test";
import assert from "node:assert/strict";
import { parseDoneKeys, parsePairStatuses, parseSpecCommitLog, orcaPendingAlertKey, failedPairAlertKey } from "../scripts/status-lib.mjs";

const PIPE_STATUS = [
  "| spec_id | spec_path | spec_sha8 | status | files | finished_at |",
  "| --- | --- | --- | --- | --- | --- |",
  "| alpha | agents/specs/alpha.json | aaaaaaaa | done | results/alpha-aaaaaaaa.json | 2026-12-14T10:00:00Z |",
  "| beta | agents/specs/beta.json | bbbbbbbb | failed | results/beta-bbbbbbbb.json | 2026-12-14T11:00:00Z |",
  "| beta | agents/specs/beta.json | bbbbbbbb | done | results/beta-bbbbbbbb.json | 2026-12-14T12:00:00Z |",
].join("\n");

test("parseDoneKeys: strict pipe rows, header/separator excluded", () => {
  const keys = parseDoneKeys(PIPE_STATUS);
  assert.equal(keys.size, 2);
  assert.ok(keys.has("agents/specs/alpha.json@aaaaaaaa"));
  assert.ok(keys.has("agents/specs/beta.json@bbbbbbbb"));
  assert.ok(!keys.has("spec_path@spec_sha8"));
});

test("parseDoneKeys: tolerant comma rows and NUL-garbled appends close a pair", () => {
  const garbled = PIPE_STATUS + "\nagents/specs/gamma.json, cccccccc, done\0\0junk| delta | agents/specs/delta.json | dddddddd | done |";
  const keys = parseDoneKeys(garbled);
  assert.ok(keys.has("agents/specs/gamma.json@cccccccc"), "comma row");
  assert.ok(keys.has("agents/specs/delta.json@dddddddd"), "garbled pipe row after NULs");
});

test("parseDoneKeys: full-length sha in a row does not collapse to a false sha8 pair", () => {
  const keys = parseDoneKeys("| x | agents/specs/x.json | aaaaaaaa1234 | done |");
  assert.ok(keys.has("agents/specs/x.json@aaaaaaaa1234") || keys.size === 1);
  // The strict pass keeps column 3 verbatim; the tolerant pass must not
  // invent the 8-char prefix as a separate key.
  assert.ok(!keys.has("agents/specs/x.json@aaaaaaaa"));
});

test("parseDoneKeys: empty/nullish input yields an empty set", () => {
  assert.equal(parseDoneKeys("").size, 0);
  assert.equal(parseDoneKeys(null).size, 0);
  assert.equal(parseDoneKeys(undefined).size, 0);
});

test("parsePairStatuses: per-pair history in file order, lastDate from the newest row", () => {
  const map = parsePairStatuses(PIPE_STATUS);
  assert.deepEqual(map.get("agents/specs/alpha.json@aaaaaaaa").statuses, ["done"]);
  assert.deepEqual(map.get("agents/specs/beta.json@bbbbbbbb").statuses, ["failed", "done"]);
  assert.equal(map.get("agents/specs/beta.json@bbbbbbbb").lastDate, "2026-12-14T12:00:00Z");
});

test("parsePairStatuses: comma rows and status-less mentions do not fake a status", () => {
  const text = PIPE_STATUS + "\nagents/specs/gamma.json, cccccccc, failed, 2026-12-15T09:30:00Z\nsee agents/specs/alpha.json@aaaaaaaa for details";
  const map = parsePairStatuses(text);
  assert.deepEqual(map.get("agents/specs/gamma.json@cccccccc").statuses, ["failed"]);
  assert.equal(map.get("agents/specs/gamma.json@cccccccc").lastDate, "2026-12-15T09:30:00Z");
  // The bare mention appends no status (last status stays "done").
  assert.deepEqual(map.get("agents/specs/alpha.json@aaaaaaaa").statuses, ["done"]);
});

const LOG = [
  "1111111111111111111111111111111111111111|1700000099",
  "agents/specs/newer.json",
  "",
  "2222222222222222222222222222222222222222|1700000000",
  "agents/specs/newer.json",
  "agents/specs/older.json",
].join("\n");

test("parseSpecCommitLog: first (newest) occurrence wins, %ct parsed", () => {
  const m = parseSpecCommitLog(LOG);
  assert.equal(m.get("agents/specs/newer.json").shaFull.slice(0, 8), "11111111");
  assert.equal(m.get("agents/specs/newer.json").commitSec, 1700000099);
  assert.equal(m.get("agents/specs/older.json").shaFull.slice(0, 8), "22222222");
});

test("parseSpecCommitLog: bare %H (watcher format) yields commitSec null", () => {
  const m = parseSpecCommitLog("3333333333333333333333333333333333333333\nagents/specs/x.json");
  assert.equal(m.get("agents/specs/x.json").commitSec, null);
  assert.equal(m.get("agents/specs/x.json").shaFull.slice(0, 8), "33333333");
});

test("alert keys: stable across runs (no volatile age/timestamp embedded)", () => {
  const a = orcaPendingAlertKey("agents/specs/x.json", "abcd1234");
  assert.equal(a, orcaPendingAlertKey("agents/specs/x.json", "abcd1234"));
  assert.equal(a, "orca-pending:agents/specs/x.json@abcd1234");
  assert.ok(!/\d+min/.test(a), "age must not be part of the dedupe key (round-2 bug)");
  const f = failedPairAlertKey("agents/specs/y.json@12345678");
  assert.equal(f, "failed-pair:agents/specs/y.json@12345678");
  assert.notEqual(a, f);
});

test("parseSpecCommitLog: empty input and paths before any header are ignored", () => {
  assert.equal(parseSpecCommitLog("").size, 0);
  assert.equal(parseSpecCommitLog(null).size, 0);
  assert.equal(parseSpecCommitLog("agents/specs/orphan.json\n4444444444444444444444444444444444444444\nagents/specs/y.json").has("agents/specs/orphan.json"), false);
});

test("parseSpecCommitLog: strips monorepo prefix and preserves pre-migration paths", () => {
  const log = [
    "5555555555555555555555555555555555555555|1797536512",
    "bridges/gpt-openbot/agents/specs/new.json",
    "bridges/gpt-openbot/agents/specs/edited.json",
    "",
    "6666666666666666666666666666666666666666|1797475324",
    "agents/specs/edited.json",
    "agents/specs/legacy.json",
  ].join("\n");
  const map = parseSpecCommitLog(log, "bridges/gpt-openbot/");
  assert.equal(map.get("agents/specs/new.json")?.shaFull, "5555555555555555555555555555555555555555");
  assert.equal(map.get("agents/specs/edited.json")?.shaFull, "5555555555555555555555555555555555555555");
  assert.equal(map.get("agents/specs/legacy.json")?.shaFull, "6666666666666666666666666666666666666666");
});
