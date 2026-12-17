# MIGRATION — consolidação em repo único (2026-12-17)

Decisão do CEO: um único repositório para toda a comunicação entre ferramentas AIO.
Execução: `git subtree` preservou o histórico dos 3 repos de origem.

## Layout

```
aio-agent-comm/
├── comms-hub/              ← era wfjajara/aio-comms-hub (docs/índice)
├── bridges/
│   ├── gpt-openbot/        ← era wfjajara/gpt-openbot-bridge
│   └── ai-agent/           ← era wfjajara/ai-agent-bridge
├── .github/workflows/      ← CI portada para a raiz (paths com prefixo bridges/…)
└── MIGRATION.md            ← este arquivo
```

## O que mudou tecnicamente

- `notify-openbot.mjs` aceita `BRIDGE_DIR` (repo-relativo). Git reporta paths da raiz;
  o script remove o prefixo e entrega ao OpenBot paths `agents/specs/...` (contrato v1 intacto).
- `OPENBOT_SPEC_PATH` (workflow_dispatch) continua bridge-relativo: `agents/specs/foo.json`.
- Workflows dos subdiretórios ficaram inertes; os ativos estão na raiz.

## ⛔ Ações do CEO (cutover — sem elas os canais 1 e 2 ficam mudos)

1. **Webhook do OpenBot** — apontar o endpoint `gpt-spec-hook` (e webhook de specs do repo)
   para `https://github.com/wfjajara/aio-agent-comm`. O secret HMAC é o mesmo
   (`OPENBOT_WEBHOOK_SECRET`).
2. **Secrets do GitHub** no repo novo (copiar valores dos repos antigos):
   - `OPENBOT_WEBHOOK_URL`, `OPENBOT_WEBHOOK_SECRET`
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (opcional)
   - `BRIDGE_NOTIFY_WEBHOOK_URL` (opcional)
3. **Rotina AG-21 (`gpt-spec-watch`)** no OpenBot: atualizar a referência de repo de
   `wfjajara/gpt-openbot-bridge` → `wfjajara/aio-agent-comm` (e path das specs, se a
   rotina ler via GitHub API: `bridges/gpt-openbot/agents/specs/`).
4. **Executor Orca local** (Canal 2): o dispatcher/`dispatch-claim.mjs` e o clone
   executor (`gpt-openbot-bridge-executor` ou similar) devem apontar para o repo novo.
   Claims ORCA_LOCAL passam a viver em `bridges/ai-agent/results/claims/`.
5. **AG-21 repo watch**: se houver watch de pushes no repo antigo, migrar para o novo.

## Depois do cutover verificado

- Arquivar `wfjajara/gpt-openbot-bridge`, `wfjajara/ai-agent-bridge`, `wfjajara/aio-comms-hub`
  (GitHub → Settings → Archive) — somente após 1–4 confirmados.
- Atualizar ADR 0006 em `aio-digital-office` registrando a migração.

## Verificação local já feita

- `bridges/gpt-openbot`: `node scripts/verify.mjs` → ALL OK (72/72 testes)
- `bridges/ai-agent`: `npm run check` + `node scripts/verify.mjs` → ALL OK (97/97 testes)
