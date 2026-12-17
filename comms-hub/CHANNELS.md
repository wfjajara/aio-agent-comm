# CHANNELS — matriz de canais de comunicação AIO

Coluna `last reviewed` é obrigatória; revisão mensal (CEO ou agente designado).
`Fonte de verdade` aponta o repo dono — conteúdo mutável (contratos, specs,
status) vive lá; este arquivo **só indexa**.

## Matriz

| ID | Canal | Origem → Destino | Transporte | Repo dono / fonte de verdade | Auditoria | Status | Last reviewed |
|---|---|---|---|---|---|---|---|
| 0 | Canal local CLI (genérico) | Qualquer agente local (Orca/OpenCode, Claude Code, Devin) → OpenBot (PC do CEO) | `openbot-cli.mjs` (Local scripts: `%APPDATA%\OpenBot\automation\{url,token,headers}`) | docs: este repo (`channels/orca-openbot-local/`); código: CLI da OpenBot (fora dos repos) | ❌ sem registro em `results/` | ✅ 2026-12-16 (readback 10/10, convocação AG-ORCH ok, latência 17–50 s) | 2026-12-17 |
| 1 | Canal 1 | GPT web → OpenBot | spec GitHub → webhook HMAC → rotina `gpt-spec-watch` (AG-21) no OpenBot | [aio-agent-comm](https://github.com/wfjajara/aio-agent-comm) → `bridges/gpt-openbot/` | ✅ `results/STATUS.md` | ✅ funcional (spec de config dos 10 agentes falhou: `9d33a1f2`, sem CLI no executor) | 2026-12-17 |
| 2 | Canal 2 | GPT web → Orca/OpenCode | spec `ORCA_LOCAL` → executor Orca → adaptador `export-gpt-result.mjs` | [aio-agent-comm](https://github.com/wfjajara/aio-agent-comm) → `bridges/ai-agent/` | ✅ `results/STATUS.md` | ✅ funcional (G1–G6, PR #16) | 2026-12-17 |
| 3 | Canal 3 | Claude Code local → OpenBot | reuso do Canal 0 (`openbot-cli`), sem código novo — Opção A aprovada pelo CEO em 2026-12-17 | proposta: [channels/claude-code-local/](channels/claude-code-local/claude-code-local-channel.md) | ❌ sem registro em `results/` | ✅ funcional via reuso do Canal 0 | 2026-12-17 |

## Detalhes do canal 0 (local)

- **CLI:** `C:\Users\WFJA\AppData\Local\Programs\OpenBot\resources\cli\openbot-cli.mjs`
- **Leitura:** `node openbot-cli.mjs list --json` → exit 0
- **Execução:** `node openbot-cli.mjs run <id|nome> "<msg>" --wait --timeout 120s [--json]`
- **Exit codes:** 0 ok · 1 turno falhou · 2 usage · 3 aguardando pessoa · 4 timeout · 5 OpenBot inacessível
- **Latência medida (2026-12-16):** 17,2 s (texto) / 49,8 s (json) / 0 s em falha 429 (quota OpenRouter `free-models-per-day`)
- **Equipe AIO (10 IDs):** ver [channels/orca-openbot-local/orca-cli-local-channel.md](channels/orca-openbot-local/orca-cli-local-channel.md)
- **Limitações:** sem auditoria; quota free; somente este PC; AG-05/AG-06 sem rotinas

## Canais previstos (ainda não existentes)

| ID | Canal | Status |
|---|---|---|
| 4 | Cloud → OpenBot | não implementado |
