# Environment baseline — gpt-openbot-bridge

Fonte unica de ambiente deste repo. O `.env.example` anotado aponta para ca.

## Variaveis usadas pelo bridge (runtime)

| Variavel | Onde vive | Obrigatoria | Efeito |
|---|---|---:|---|
| `OPENBOT_WEBHOOK_URL` | GitHub Actions secret | sim (no CI) | Endpoint HTTPS da rotina `gpt-spec-hook` (sem credencial embutida) |
| `OPENBOT_WEBHOOK_SECRET` | GitHub Actions secret | sim (no CI) | Chave HMAC-SHA256 das entregas (nunca vai a header/spec/commit) |

Leitura: `scripts/openbot-webhook.mjs` (`getWebhookConfig`). Testes locais
nao precisam de nenhuma das duas (fetch injetado).

## Variaveis do runner (auto-injetadas, nao definir)

`GITHUB_EVENT_BEFORE`, `GITHUB_SHA`, `GITHUB_REPOSITORY`, `GITHUB_RUN_ID`,
`GITHUB_RUN_ATTEMPT` — consumidas pelo step inline de `openbot-spec.yml`.

## Variaveis NAO usadas pelo bridge

O restante do `.env.example` e o template generico AIOX de tooling de agente
local (LLMs, Supabase, ClickUp etc.): **nao sao lidas pelo bridge**. Ficam
anotadas como tooling (nao removidas na onda de 2026-12-12) porque o `.env`
local as espelha e tooling AIOX pode consumi-las; remocao exige confirmar
quais chaves o snapshot `.aiox-core` le (ver backlog).

## Arquivos locais

- `.env` — local, **gitignored**, nunca commitar (o verify falha se rastreado).
- `.env.example` — template anotado; valores reais so em Actions secrets.
- `openbot-failed-events.json` — artefato gerado por run com falhas; gitignored.

## Runtime

Node oficial **24** (`.nvmrc`, `engines`, CI). `fetch` global + `node:test`
exigem Node >= 20 na pratica; a familia 24 e a pinada para nao derivar.
