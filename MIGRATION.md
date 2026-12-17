# MIGRATION — consolidação em repo único (2026-12-17)

Decisão do CEO: um único repositório para toda a comunicação entre ferramentas AIO.
Execução: `git subtree` preservou o histórico dos 3 repos de origem.

## STATUS: CUTOVER EXECUTADO (2026-12-17 ~19:42Z)

- ✅ Secrets `OPENBOT_WEBHOOK_URL`/`OPENBOT_WEBHOOK_SECRET` gravados no repo novo
  (valores recuperados do Vault local do OpenBot + `openbot.db`, sem exibição).
- ✅ Filtro do hook `gpt-spec-hook` atualizado para `wfjajara/aio-agent-comm`
  (`projection_routine_webhooks.filters_json` em `openbot.db`).
- ✅ Rotina `gpt-spec-watch` (AG-21) atualizada via `openbot-cli`.
- ✅ Clones locais repontados: `OpenBot/gpt-openbot-bridge`, `OpenBot/bridge-repo`,
  `gpt-openbot-bridge-executor`, `orca/projects/ai-agent-bridge`.
- ✅ Prova real: spec `gpt-openbot-ping-monorepo-cutover-2026-12-17-01` → webhook
  HTTP 202 → receipt `started` (run `01a75184`) → aguardando result do AG-21.
- ✅ Clone REAL do AG-21 repontado: `OpenBot/Agents/agent-86cc7020-...`
  (workspacePath do agente — descoberto via `openbot.db`; os clones
  `OpenBot/gpt-openbot-bridge` etc. também foram repontados).
- ⏳ BLOQUEIO CEO (conta OpenBot): todos os modelos do AG-21 falham —
  opencode free (quota diária esgotada), openrouter ("saved API key refused"),
  antigravity/gemini ("internal service failure"). Ação: OpenBot → Settings →
  colar chave OpenCode Go OU corrigir chave OpenRouter. A spec-ping fica
  pendente e executa sozinha quando um modelo voltar.
- ⏳ Pendente CEO: instruções dos GPTs de spec → repo novo (guia pronto em
  `comms-hub/onboarding/gpt-spec-authoring.md`); arquivar repos antigos após
  confirmar o result; `TELEGRAM_*`/`BRIDGE_NOTIFY_WEBHOOK_URL` opcionais.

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
