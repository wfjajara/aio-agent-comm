# aio-comms-hub

> **Camada de documentação dentro do monorepo [`aio-agent-comm`](https://github.com/wfjajara/aio-agent-comm)** (migração 2026-12-17; antes era o repo privado `wfjajara/aio-comms-hub`). Este diretório `comms-hub/` **só documenta** — código, CI, specs de runtime e contratos vivem em `bridges/` na raiz do monorepo.

**Índice definitivo de todos os canais de comunicação entre as ferramentas que o AIO usa** (Orca/OpenCode, GPT web, OpenBot, e futuros Claude/Cloud/etc). Resolve a pergunta *"em qual repo eu olho para a comunicação?"*.

**Este diretório não contém código de pontes, specs de runtime nem segredos.** Código, CI e contratos ficam em `bridges/` (ver `../MIGRATION.md`).

## Canais (fonte de verdade = repo dono)

| # | Canal | Origem → Destino | Repo dono | Auditoria | Status | Última revisão |
|---|---|---|---|---|---|---|
| 0 | [Canal local CLI](channels/orca-openbot-local/orca-cli-local-channel.md) | Qualquer agente local → OpenBot (neste PC) | `bridges/gpt-openbot/` (docs/código do transporte) | sem registro em `results/` | ✅ funcional | 2026-12-17 |
| 1 | Canal 1 | GPT web → OpenBot (via GitHub + AG-21) | `bridges/gpt-openbot/` | `results/STATUS.md` | ✅ funcional | 2026-12-17 |
| 2 | Canal 2 | GPT web → Orca (`ORCA_LOCAL`) | `bridges/ai-agent/` | `results/STATUS.md` via adaptador | ✅ funcional | 2026-12-17 |
| 3 | [Canal 3](channels/claude-code-local/claude-code-local-channel.md) | Claude Code local → OpenBot (reuso do Canal 0) | este repo (docs); transporte = Canal 0 | sem registro em `results/` | ✅ funcional via reuso | 2026-12-17 |

**Mapa mental e fluxogramas do canal local:** [channels/orca-openbot-local/orca-cli-local-diagrams.md](channels/orca-openbot-local/orca-cli-local-diagrams.md).

## Quem executa o quê (sem corrida)

| Situação | Quem executa |
|---|---|
| Pedido do CEO agora, ação imediata | **Canal local** (CLI neste PC) — Orca dispara direto |
| Pedido formal do GPT web com evidência | **Canal 1** (spec em `bridges/gpt-openbot/agents/specs/` → AG-21) |
| Pedido do GPT para tarefa no Orca | **Canal 2** (spec `ORCA_LOCAL` em `bridges/ai-agent/`) |

Detalhe das trancas anti-mistura: `bridges/gpt-openbot/docs/operations/orca-executor.md`.

## Estrutura

```
CHANNELS.md            ← matriz detalhada (transporte, exit codes, dono, last reviewed)
channels/              ← 1 pasta por canal: narrativa, diagramas, latência, limitações
onboarding/            ← guias para configurar ferramentas (ex.: gpt-spec-authoring.md)
AGENTS.md              ← regras para agentes que escrevem aqui
CONTRIBUTING.md        ← o que entra / o que NUNCA entra
CHANGELOG.md           ← histórico
../.github/workflows/  ← CI na raiz do monorepo (ci-comms-hub.yml: link check + gitleaks)
```

Pastas como `runbooks/`, `incidents/`, `onboarding/` serão criadas **somente quando houver conteúdo real** (regra anti-lixo da avaliação DevOps).

## Regra de ouro

> **O hub indexa, nunca duplica contrato mutável.** Se é insumo de CI/trancas/segredo ou output de execução, não sai do repo de código.
