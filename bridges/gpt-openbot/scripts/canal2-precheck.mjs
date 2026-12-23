#!/usr/bin/env node
// Precheck barato para a automacao "Bridge executor canal 2 (ORCA_LOCAL)".
// Exit 0 = existe spec ORCA_LOCAL pendente (automation deve rodar).
// Exit 1 = fila vazia (automation e pulada, sem gastar sessao de agente).
// Reusa ops-status.mjs --json (que ja calcula queues.canal2_orca_local).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const r = spawnSync(process.execPath, [path.join(here, "ops-status.mjs"), "--json"], {
  encoding: "utf8",
  timeout: 170000,
  stdio: ["ignore", "pipe", "pipe"],
});
if (r.error || r.status === null) process.exit(1); // falha -> skip conservador
try {
  const panel = JSON.parse(r.stdout);
  const pending = (panel.queues && panel.queues.canal2_orca_local || []).length;
  process.exit(pending > 0 ? 0 : 1);
} catch {
  process.exit(1);
}
