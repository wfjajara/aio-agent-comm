# aio-agent-comm

Repositório único de **comunicação entre agentes/ferramentas AIO**: Orca/OpenCode, GPT web, Claude Code, OpenBot e futuras LLMs.

Consolida (com histórico git preservado via `git subtree`) três repos:

| Diretório | Origem | Papel |
|---|---|---|
| `bridges/gpt-openbot/` | `wfjajara/gpt-openbot-bridge` | Canal 0 (CLI local genérico → OpenBot) + Canal 1 (GPT web → OpenBot via specs/contrato v1) |
| `bridges/ai-agent/` | `wfjajara/ai-agent-bridge` | Canal 2 (GPT web → Orca via specs `ORCA_LOCAL`) |
| `comms-hub/` | `wfjajara/aio-comms-hub` | Documentação/índice de todos os canais (`CHANNELS.md`) |

## Mapa rápido

- **"Onde eu olho para a comunicação?"** → `comms-hub/CHANNELS.md`
- **Spec do GPT web → OpenBot** → `bridges/gpt-openbot/agents/specs/`
- **Resultados/auditoria** → `bridges/*/results/STATUS.md`
- **Cutover e pendências** → `MIGRATION.md`

## CI (raiz do monorepo)

| Workflow | Escopo |
|---|---|
| `ci-gpt-openbot.yml` | verify + 72 testes do bridge GPT/OpenBot |
| `openbot-spec.yml` | webhook HMAC → OpenBot quando `bridges/gpt-openbot/agents/specs/**` muda |
| `notify-result.yml` | aviso Telegram/webhook quando `results/` muda |
| `ci-ai-agent.yml` | verify + 97 testes do bridge Orca (matrix ubuntu/windows × node 20/22) |
| `ci-comms-hub.yml` | lychee (links) + gitleaks (segredos) nos docs |

## Regras

- Contratos/specs/results são **imutáveis uma vez adjudicados** — SHAs e paths `agents/specs/...` são preservados (o bridge reporta paths relativos a `bridges/gpt-openbot/` via `BRIDGE_DIR`).
- Segredos só em GitHub Secrets / `.env` local — nunca commitados.
- Workflows dentro de `bridges/*/.github/` são **históricos/inertes** — o GitHub só executa `.github/workflows/` da raiz.
