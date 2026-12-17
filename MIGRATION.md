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

**Kit de cutover pronto em `cutover/`:**
- `cutover/ag21-gpt-spec-watch-instruction.txt` — nova instrução da rotina (paths `bridges/gpt-openbot/`).
- `cutover/cutover-local.ps1` — script que atualiza a rotina do AG-21 e reponta os clones locais.

1. **Secrets do GitHub** no repo novo (valores só existem nos secrets do repo antigo —
   o GitHub não permite leitura; re-entrar os mesmos valores ou gerar novos e atualizar
   o hook `gpt-spec-hook` no OpenBot para o novo par URL/secret):
   - `OPENBOT_WEBHOOK_URL`, `OPENBOT_WEBHOOK_SECRET`
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (opcional)
   - `BRIDGE_NOTIFY_WEBHOOK_URL` (opcional)
2. **Rodar `cutover/cutover-local.ps1`** — atualiza a rotina `gpt-spec-watch` do AG-21
   (via `openbot-cli`) e reponta os clones `OpenBot/gpt-openbot-bridge`,
   `OpenBot/bridge-repo` e `gpt-openbot-bridge-executor` para `aio-agent-comm`.
3. **Executor Orca local** (Canal 2): ajustar prompts/workspaces Orca que referenciarem
   `ai-agent-bridge` → `aio-agent-comm/bridges/ai-agent`. Claims ORCA_LOCAL passam a
   viver em `bridges/ai-agent/results/claims/`.
4. **Instruções do lado GPT** (ChatGPT/GPTs de specs): apontar criação de specs para
   `wfjajara/aio-agent-comm` em `bridges/gpt-openbot/agents/specs/` (Canal 1) e
   `bridges/ai-agent/` (Canal 2).
5. **Webhook do OpenBot** — o hook `gpt-spec-hook` deve aceitar eventos do repo novo
   (a URL/secret HMAC é a mesma configurada nos secrets do passo 1).

## Depois do cutover verificado

- Arquivar `wfjajara/gpt-openbot-bridge`, `wfjajara/ai-agent-bridge`, `wfjajara/aio-comms-hub`
  (GitHub → Settings → Archive) — somente após 1–4 confirmados.
- Atualizar ADR 0006 em `aio-digital-office` registrando a migração.

## Verificação local já feita

- `bridges/gpt-openbot`: `node scripts/verify.mjs` → ALL OK (72/72 testes)
- `bridges/ai-agent`: `npm run check` + `node scripts/verify.mjs` → ALL OK (97/97 testes)
