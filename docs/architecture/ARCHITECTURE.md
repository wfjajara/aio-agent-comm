# Architecture — gpt-openbot-bridge

Documento vivo de arquitetura. Decisoes datadas ficam em
`docs/reports/`; este arquivo descreve o estado atual e o plano adotado.

## O que o repo e

Uma ponte de entrega **repo → OpenBot**: specs de agentes versionadas como
JSON em `agents/specs/` sao entregues, com assinatura HMAC, para a rotina
externa `gpt-spec-hook` do OpenBot. O repo e a fonte da verdade das specs;
o OpenBot e uma derivacao a jusante (falha de entrega nunca bloqueia merge
de spec — eventos falhos viram artefato de run para replay).

## Componentes (codigo proprio, ~330 linhas)

| Componente | Onde | Papel |
|---|---|---|
| Transporte assinado | `scripts/openbot-webhook.mjs` (86l) | `getWebhookConfig` (HTTPS-only, sem credencial embutida, secrets so via env) + `postSignedEvent` (HMAC-SHA256 sobre `timestamp.deliveryId.body`, retry so em 503 com delays 1s/2s, 429 fail-fast para proteger quota, timeout 10s por tentativa). Testado com fetch/sleep/now injetados. |
| Orquestracao de entrega | heredoc inline em `.github/workflows/openbot-spec.yml` (~62l) | Descoberta de specs alteradas (`git diff --diff-filter=AMR` ou `ls-files` em replay), parse JSON, envelope `{type, occurredAt, data:{repository,path,commit,spec}}`, limite 64 KiB, `deliveryId` por run, coleta de falhas → artefato. **Ponto fraco conhecido: nao testavel localmente (ver plano).** |
| Specs (dados) | `agents/specs/*.json` (6) | Contratos de tarefa/teste para o OpenBot. Sem schema proprio ate a Fase 2. |
| Results (dados) | `results/*.json` (6) + `STATUS.md` | Retornos gravados pelo lado OpenBot (produtor externo ao repo, unico escritor). Contrato v1 + indice append-only em `docs/operations/return-contract.md` (2026-12-13). |
| Testes | `test/openbot-webhook.test.mjs` (104l, 10 testes) | Cobrem config, 200/202, 429, retry 503, 400. Nao cobrem o heredoc nem vetor HMAC exato. |
| Gate local | `scripts/verify.mjs` + `package.json` | Estrutura + parse das specs + testes (desde 2026-12-12). |

## Jornada de uma spec (estado real observado)

1. Autor edita/comita JSON em `agents/specs/` e faz push em `main`.
2. `openbot-spec.yml` dispara (paths `agents/specs/**`): seleciona arquivos
   alterados vs `github.event.before`, monta envelope assinado e posta no
   webhook. `200/202` = aceito (ou deduplicado), nao concluido.
3. O webhook (`gpt-spec-hook`) so valida e responde (ack, nunca escreve no
   repo). A execucao/retorno e do produtor de polling `gpt-spec-watch`
   (~3 min, **fora deste repo**): grava o par JSON+resumo do contrato v1 e a
   linha correspondente em `results/STATUS.md`, commita so `results/` e
   pusha em `main` (protocolo completo em
   `docs/operations/return-contract.md`). Sao **dois canais com papeis
   separados** — webhook nao executa, polling nao e acionado pelo repo.
4. Falha de entrega: warning + artefato `openbot-failed-events.json`;
   recuperacao = `workflow_dispatch` (replay de todas as specs atuais).

## Opcoes de arquitetura avaliadas (raio-x 2026-12-12)

| Opcao | Resumo | Veredito |
|---|---|---|
| **A — Workflow-como-produto + extracao** | Manter o GitHub Actions, extrair a orquestracao do heredoc para `scripts/notify-openbot.mjs` puro/injetavel e testavel; workflow vira casca fina. | **Adotada.** Zero infra nova, preserva "git e a verdade", reversivel por revert. |
| B — Servico standalone | Servidor/funcao dedicada com fila/DLQ, dedupe persistido por conteudo, API de replay. | So com gatilho objetivo (falha recorrente alta, volume/latencia). Custo de ops desproporcional a ~150 linhas proprias e 6 specs. A Fase 1 e pre-requisito que nao se perde. |
| C — So padronizar | Corrigir dispatch/pins/env/gate sem extrair. | Insuficiente: deixa a causa-raiz (logica em string YAML sem teste). E a Fase 0 da Opcao A. |

## Plano adotado (fases test-guarded, reversiveis)

- **Fase 0 — guardrails + bugfix (aplicada 2026-12-12):** `.nvmrc`=24 com
  `setup-node` nos dois workflows; `package.json` + `scripts/verify.mjs`;
  fix do replay (`before` vazio = todas as specs); triggers do workflow de
  teste incluindo `main`; timeout por tentativa no fetch; `.env.example`
  anotado; `.gitignore` de credenciais.
- **Fase 1 — extrair orquestracao:** testes de caracterizacao primeiro
  (selecao de paths, envelope golden, fronteira 64 KiB, `deliveryId`,
  sucesso parcial), depois mover para `scripts/notify-openbot.mjs` com
  dependencias injetadas e modo dry-run; workflow passa a chamar o script.
  A branch remota `fix/event-driven-webhook-hardening-2026-12-07` tem um
  molde dessa extracao (`send-agent-specs.mjs`), mas com politica inferior
  (retenta 429) — usar como referencia, nao mergear como esta.
- **Fase 2 — contrato de spec:** JSON Schema aditivo (`additionalProperties:
  true`, obrigatorios em ondas com grandfathering das specs atuais sem
  `id`), validacao em PR separada de erro de entrega, decisao documentada
  sobre spec deletada (evento `agent.spec.deleted` vs ressincronizacao) e
  sobre `deliveryId` content-addressed (so apos confirmar a chave/TTL de
  dedupe do lado OpenBot — nao inventar semantica alheia). Mover fixture
  `exemplo.json` para fora do path de producao.
- **Fase 3 (condicional):** reavaliar a Opcao B somente com gatilho objetivo.

## Invariantes a preservar

- Segredos so em Actions secrets; nunca em spec/commit/log de body.
- Entrega e best-effort com artefato: status `200/202` nao afirma
  conclusao; correlacao spec->result = par (`spec_path`, `spec_sha`) no
  `results/STATUS.md` (o `deliveryId` so existe no log do job).
- 429 nao se retenta (quota compartilhada); 503 retenta no maximo 2x.
- Git e a verdade: apagar spec hoje nao notifica (conhecido; Fase 2 decide).
