# ADR-0004 — Visibilidade operacional em um painel; git sempre em lote

Status: Aceito — 2026-12-15

## Contexto

Diagnosticar "a ponte esta travada?" exigia arqueologia manual no log.
Scripts que faziam 1 spawn git por spec (watcher a cada minuto,
ops-status) levavam >60–90s por execucao nesta maquina e se enfileiravam
atras do scheduler.

## Decisao

1. `scripts/ops-status.mjs` e o painel unico (somente leitura): filas
   pendentes por canal com idade, pares indexados, pares `failed`
   recentes, contadores de log (scheduler/lock/quota, ultima hora) e
   processos `opencode` vivos. Exit 2 = alerta (pendencia ORCA >30 min
   ou par `failed` nos ultimos 7 dias). Agendado de hora em hora.
2. Git em lote por padrao: um `git log --name-only` (newest-first) resolve
   o sha de todas as specs; um `git grep -l` resolve `OPENBOT_DIRECT`.
   Proibido spawn git por spec em scripts agendados.
3. Stdio limpo de MCPs locais: qualquer servidor MCP lancado via
   PowerShell deve usar shim `-NoProfile` (o banner do perfil entra no
   stdout e quebra o handshake JSON-RPC). Verificado em 2026-12-15:
   nenhum MCP `github` esta definido nos configs do OpenCode
   (`~/.config/opencode/*.json|jsonc`) nem em `~/.claude.json`; a regra
   vale para qualquer MCP local futuro e para todos os shells de
   automacao (ja usam `-NoProfile`).

## Consequencias

- Estado e alertas visiveis em uma tela, sem arqueologia.
- Ticks de 1 min do watcher voltam a custar segundos, nao minutos.
