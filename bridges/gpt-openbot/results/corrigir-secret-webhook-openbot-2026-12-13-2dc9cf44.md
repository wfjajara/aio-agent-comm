# corrigir-secret-webhook-openbot-2026-12-13 — 2dc9cf44

## Resultado

**done** — canal webhook GPT -> GitHub -> OpenBot aceito e confirmado. Sincronizacao do
`OPENBOT_WEBHOOK_SECRET` ja aplicada em 2026-12-13 (20:44:13Z) e provada por entregas
posteriores aceitas. Nenhum valor de credencial exposto.

## Resumo

- Secret da rotina rotacionado em 2026-12-13T20:25:40Z e GitHub Secret regravado em
  20:44:13Z pelo caminho autorizado (registros em `docs/operations/homologation-2026-12-13.md`).
- Depois disso: replay de 9 specs com HTTP 202, push normal com HTTP 202 e, nesta
  execucao, run `49179246269` aceito com **HTTP 200** em 2026-12-13T23:31:48Z.
- Receipt criado no OpenBot as 23:31:43Z (status `started`) e run da `gpt-spec-hook`
  concluida `succeeded` as 23:43:34Z.
- ACK (hook, so valida) e execucao/retorno (watch, grava em `results/`) confirmados como
  canais distintos no contrato v1.

## Evidencias

| Item | Evidencia | Quando (UTC) |
|---|---|---|
| Rotacao + regravacao do secret | `homologation-2026-12-13.md` (Fase 3) | 2026-12-13 20:25 / 20:44 |
| Entrega aceita no Actions | run `49179246269`, log "HTTP 200 ... after 2 attempt(s)" | 2026-12-13 23:31:48 |
| Receipt no OpenBot | `projection_webhook_receipts`, delivery `spec-3697661f...-49179246269-1`, status `started` | 2026-12-13 23:31:43 |
| Execucao da hook | `openbot.list_routines`, lastRun `succeeded` | 2026-12-13 23:43:34 |
| Perna de retorno | polling `gpt-spec-watch` gravando results/ (contrato v1) | desde 2026-12-13 |

## Pendencias

1. **Nova spec de validacao end-to-end** nao criada: o escopo de commit do produtor e
   somente `results/` (rotina passo 7), entao uma spec nova teria de vir do lado
   GPT/CEO para ser versionada. Precisa de decisao/criacao la.
2. **Atualizacao incremental** de `homologation-2026-12-13.md` e `backlog.md` com as
   evidencias das 23:31Z nao foi commitada pelo mesmo limite de commit; a evidencia
   nova esta registrada neste result.
3. Nenhuma rotacao de secret nova foi feita nesta execucao (correto: spec proibe
   gerar/rotacionar segredo).
