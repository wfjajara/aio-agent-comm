# AIO OpenBot Healthcheck (prototipo somente-leitura)

Diagnostico consolidado em um unico comando: CLI local (quando presente),
roster canonico de dez agentes da spec
`agents/specs/aio-openbot-healthcheck-2026-12-16.json`, evidencia ja gravada
em `results/*.json` (dedupe de pings) e diagnostico do fluxo
hook/watcher. Saida: `reports/openbot-healthcheck-<AAAA-MM-DD>.json` e `.md`
com timestamp UTC, matriz dos dez agentes e limitacoes explicitas.

## Comando unico

```powershell
powershell -File scripts\openbot-healthcheck.ps1
```

Equivalente em Node: `node scripts/openbot-healthcheck.mjs`
(opcoes `--spec <caminho>` e `--out-dir <dir>`).

## Codigos de saida

| Exit | Status | Significado |
|---|---|---|
| 0 | PASS | CLI ao vivo com os dez IDs canonicos e resposta propria verificada |
| 1 | PARTIAL / NOT_VERIFIED | Evidencia parcial: respostas pendentes ou readback ao vivo indisponivel |
| 2 | FAIL / BLOCKED | ID canonico ausente na listagem ao vivo, ou sem CLI e sem evidencia |

## Garantias do prototipo

- Nunca envia mensagens a agentes: a comunicacao e lida da evidencia ja
  gravada (Fase 2B `80e0616f` enviou um ping aos 8 alvos elegiveis em
  2026-12-16T00:18Z; AG-04 respondeu em 2026-12-15 e nao e repetido).
- Nunca altera agentes, permissoes, credenciais, hooks, watchers/rotinas,
  modelos ou MCPs. Credenciais nunca sao impressas (presenca de env sai
  apenas como booleano por nome).
- Presenca na lista nao e disponibilidade funcional: cada agente tem estado
  separado de presenca, Local Scripts (confirmacao do CEO separada do
  readback tecnico), configuracao e comunicacao
  (CREATED/SENT/ACKED/QUEUED/REPLIED/RESULT_WRITTEN/VERIFIED).

## Diagnostico do fluxo (evidencia atual)

O webhook (`gpt-spec-hook`, via `.github/workflows/openbot-spec.yml`)
apenas ACKa (HTTP 202 = aceitacao, nao processamento). Quem executa e o
polling `gpt-spec-watch` (AG-21, 3 min); runs longos no chat do produtor
fazem os ticks seguintes serem skipped (`missedPolicy=skip`, 6 ticks em
2026-12-16T00:04Z-00:19Z) e o hook fica atras do turno em andamento.
Fontes: `results/diagnostico-execucao-gpt-spec-watch-e-fase2b-2026-12-16-89450956.json`,
`results/fase2b-validar-turnos-nativos-multiagente-roster-2026-12-16-80e0616f.json`.

## Correcoes H1-H4 (parecer AG-17, spec `corrigir-h1-h4-healthcheck-ag17-2026-12-16`)

- **H1 (evidencia estruturada do HTTP 202):** `historic_http202_evidenced`
  so e `true` com registro estruturado rastreavel: campo numerico `202` sob
  chave de status explicita (`http_status`, `status_code`,
  `webhook_http_status` ou `http202_status`) no mesmo objeto de uma fonte
  (`source`, `receipt_id`, `delivery_id`, `run_id` ou
  `webhook_receipt_id`), sem contradicao irma de recebimento/evidencia.
  Mencao textual a "HTTP 202", string `"202"` ou registro sem fonte valem
  `NOT_VERIFIED`. Campos novos: `historic_http202_status`,
  `historic_http202_evidence`, `historic_http202_basis`.
- **H2 (confirmacao do CEO derivada, nunca constante):** o booleano fixo foi
  removido. `local_scripts.ceo_confirmation` so e `true`/`false` a partir do
  campo estruturado versionado
  `local_scripts_ceo_confirmation: { confirmed: <bool>, source: <string>,
  agents?: [<codigos>] }` na spec/fonte (raiz ou `context`), validado em
  runtime. Fonte ausente, invalida ou sem `source` rastreavel — incluindo
  apenas a frase em `known_facts` — produz `NOT_VERIFIED`; escopo `agents`
  valido que nao cobre o agente produz `false` para ele. Ate a spec/fonte
  declarar esse campo, todos os agentes ficam `NOT_VERIFIED` neste campo
  (o readback tecnico segue `NOT_VERIFIED` separado).
- **H3 (snapshot/readback):** cada geracao rele somente os
  `results/*.json` ja versionados (sem rede, sem pings; ver
  `evidence_readback` no relatorio). Resposta so aparece depois de
  versionada; queued nao prova processamento — por isso o historico do
  AG-17 pos-Fase 2B segue PARTIAL ate readback versionado. Limitacao
  documentada; status global mantem `PARTIAL`.
- **H4 (ticks skipped estruturados):** a contagem vem apenas de campo
  numerico estruturado (`skipped: { count }` ou `skipped_ticks` /
  `ticks_skipped` / `skipped_count` / `skipped_ticks_observed`). Fonte
  somente textual => `NOT_VERIFIED` (sem heuristica); valores estruturados
  conflitantes => `NOT_VERIFIED`. Campos novos:
  `skipped_ticks_status`, `skipped_ticks_evidence`, `skipped_ticks_basis`.
  No diagnostico `89450956` a fonte estruturada existe
  (`routine_readback.lastRun.skipped.count = 6`), logo esse valor permanece
  `VERIFIED` — agora por parser, nao por regex sobre texto livre.

Regressoes cobrindo ausencia, contradicao, fonte valida e invalida para
H1-H4 estao em `test/openbot-healthcheck.test.mjs`. A nova revisao do AG-17
sobre a versao corrigida depende de turno proprio do AG-17 solicitado via
spec de revisao versionada pelo produtor; este prototipo nao envia ping
nem presume o parecer, e o status global permanece `PARTIAL` enquanto
faltarem readback da CLI no PC do CEO e respostas proprias pendentes.

## Execucao e recuperacao

1. No ambiente Orca/OpenCode sem `openbot-cli`, o relatorio sai PARTIAL com
   `live_runtime_access: BLOCKED` na secao CLI. Isso e o limite provado, nao
   uma simulacao de resultado.
2. No PC do CEO (onde `openbot-cli list --json` ja rodou com exit 0), rodar
   o mesmo comando para o readback ao vivo dos dez IDs.
3. Antes de qualquer ping futuro: reler o relatorio (decisoes de dedupe por
   agente), confirmar ausencia de envio/resposta recente para a mesma
   finalidade e respeitar o maximo de um ping por agente.
4. Revisao independente: solicitada ao AG-17 via spec propria de revisao;
   AG-21 nao revisa a propria execucao e o parecer nao e presumido.
5. Se exit=2 com CLI presente, tratar como FAIL real (ID canonico ausente)
   e escalar com o relatorio; nao corrigir configuracao por este prototipo.
