# Contrato de retorno (spec -> result) — v1

Finalizacao do loop em 2026-12-13: a volta do OpenBot deixa de ser arquivo
solto sem indice e vira protocolo. Este documento e a fonte unica do
formato de retorno consumido pelo GPT (web) e pelo Orca (comandante local).

## Papeis dos canais (definitivo, sem execucao dupla)

| Canal | Rotina OpenBot (agente AG-21) | Escreve no repo? | Papel |
|---|---|---|---|
| Webhook `agent.spec.updated` (GitHub Actions `openbot-spec.yml`) | `gpt-spec-hook` | **Nunca** (por instrucao) | Ack imediato: valida JSON, lista chaves, responde em ate 6 linhas |
| Polling 3 min no repo | `gpt-spec-watch` | **Sim — unico produtor** | Executa specs pendentes e grava o retorno (contrato abaixo) |

Evidencia de estado (banco local do OpenBot, lido em 2026-12-13):
`gpt-spec-hook` ativa (validacao-only, run de 2026-11-30 falhou por limite
de modelo free); `gpt-spec-watch` **pausada pelo CEO** com a instrucao
original sobrescrita pelo aviso de pausa; ultimo result gravado em
2026-12-01. Os runs do webhook em 2026-12-01 receberam HTTP 503 do
endpoint (app fora do ar na hora); em 2026-12-13 o app estava online e as
rotinas dos Stewards executavam com maioria de sucesso.

## Schema do result (arquivo `.json`, obrigatorio para resultados novos)

```json
{
  "schema": "gpt-openbot-bridge/result@1",
  "spec_id": "diagnostico-loop-2026-12-13",
  "spec_path": "agents/specs/diagnostico-loop-2026-12-13.json",
  "spec_sha": "<sha completo do ultimo commit que tocou a spec>",
  "delivery_id": "<deliveryId do webhook, se houver; senao polling-<run_id>>",
  "status": "done",
  "summary": "resumo humano curto (ate 500 caracteres)",
  "evidence": { "livre": "evidencia da execucao, sem segredos" },
  "artifacts": ["results/diagnostico-loop-2026-12-13-<spec_sha8>.md"],
  "executor": "AG-21 via gpt-spec-watch",
  "started_at": "2026-12-13T00:00:00Z",
  "finished_at": "2026-12-13T00:05:00Z"
}
```

- `status` ∈ `done | failed | rejected_needs_approval`.
- `done` na origem, nunca `completed`: qualquer valor fora do enum e
  invalido para `result@1` (o gate `scripts/verify.mjs` reprova; o helper
  `scripts/append-status.mjs` recusa status invalido no STATUS, exit 2).
- Spec mutante sem `"approved_by_ceo": true` no JSON da spec => produtor
  grava `rejected_needs_approval` e **nao executa** a parte mutante.
- Falha de execucao tambem grava result (`failed`) com o erro resumido.
  Nunca gravar segredos, tokens, segredo de webhook ou conteudo de `.env`.

## Nome e par de arquivos

- JSON: `results/<basename-da-spec>-<spec_sha8>.json` (8 primeiros hex do sha)
- Resumo humano: `results/<basename-da-spec>-<spec_sha8>.md` com secoes
  Resultado / Resumo / Evidencias / Pendencias. E o arquivo que o GPT le.
- Correlacao spec->result e por (`spec_path`, `spec_sha`) no STATUS —
  nao por nome de arquivo nem por `deliveryId` (este so vive no log do job).

## STATUS.md (indice unico da volta)

- `results/STATUS.md`: uma linha por resultado gravado, append-only.
- Spec pendente = par (spec_path, spec_sha8) ausente no STATUS.
- Fixture: `exemplo.json` esta em `test/fixtures/` desde a Fase 2
  (2026-12-13), fora de `agents/specs/` — nao entra no criterio de
  pendencia nem dispara entrega (nao executa-lo como tarefa).
- Consumidores (GPT web e Orca) leem o STATUS primeiro; nunca varrem o repo
  inteiro procurando results.

## Produtor da spec (GPT) - campos obrigatorios em spec nova

- Spec nova (2026-12-15+) sempre declara `execution_target`
  (`ORCA_LOCAL` | `OPENBOT_DIRECT`); sem o campo o gate reprova
  (ADR-0001 item 3).
- `ORCA_LOCAL` = canal 2 (AIO Agent Bridge / OrcaDev). **Nunca** e
  executado/reivindicado pelo `gpt-spec-watch` (canal 1 OpenBot). O
  `gpt-spec-watch` deve pular essas specs sem claim, sem execucao e sem
  gravar result. O helper `scripts/claim-spec.mjs` recusa claim ORCA_LOCAL
  por padrao (exit 4); override controlado exige `--allow-orca-local` **e**
  `CLAIM_ALLOW_ORCA_LOCAL=1` no ambiente.
- Spec mutante sempre declara `approved_by_ceo: true`; sem a aprovacao
  o produtor grava `rejected_needs_approval` e nao executa a parte
  mutante (nunca executa por fallback).
- A fixture `test/fixtures/exemplo.json` e legado de teste do webhook;
  nao e modelo de spec nova.

## Deveres do produtor (resumo; texto pronto-a-colar no apendice)

1. A cada polling: fetch, ler STATUS + este contrato, listar pendentes.
2. Sem pendente: sair em silencio (zero commits).
3. Pendente: se `execution_target == "ORCA_LOCAL"` (ou `destination == "ORCA_LOCAL"`), trate como canal 2 (AIO Agent Bridge): **NAO claimar, NAO executar, NAO gravar result**; pule e siga para a proxima. Para as demais, ANTES de executar, claim via `scripts/claim-spec.mjs` (commit de `results/claims/<basename>-<sha8>.json` + push e o lock; exit 4 = outro produtor venceu - pare sem executar); executar obedecendo a restricao da spec; gravar os dois arquivos + linha no STATUS SOMENTE via `scripts/append-status.mjs` (ADR-0002); commit **somente** de `results/` com a mensagem `feat(results): <spec_id> <spec_sha8>`; push em `main`; atualizar o claim para `done`/`abandoned` (ADR-0001). Specs novas declaram `execution_target` (`ORCA_LOCAL` | `OPENBOT_DIRECT`) e, quando mutantes, `approved_by_ceo: true`.
4. Maximo 3 specs por execucao, da mais antiga para a mais nova.

## Seguranca

Este repo e **publico**: specs e results sao legiveis por qualquer pessoa
via URL bruta (e o que permite o GPT gratuito ler sem connector). A regra
invariante continua: nada de credenciais em spec/result/commit/log. Se um
result futuro contiver detalhe interno sensivel, a decisao e torna-lo
privado e ler so via connector autenticado — nao seguir com result
sensivel em repo publico.

## Legado

Os 6 results pre-v1 (2026-12-01) estao semeados no STATUS como evidencia e
nao sao reescritos. O gate local (`scripts/verify.mjs`) confere: todo
`results/*.json` parseia e todo nome de arquivo de result aparece no STATUS.

## Retentativa (par com status `failed`)

- Um par (spec_path, spec_sha8) com `failed` no STATUS **nunca** volta a
  pendencia por si so, e nem o resultado nem a linha sao reescritos
  (append-only; o helper recusa par duplicado).
- Para retentar: um commit NOVO tocando a spec (ex.: bump de
  `version`/metadata) gera um novo sha — e o novo par entra como
  pendente normalmente (claim via `claim-spec.mjs`).
- O painel `scripts/ops-status.mjs` lista os pares `failed` dos ultimos
  7 dias (exit 2 = alerta); fora dessa janela, consultar o STATUS.

## Apendice — instrucao pronta para a rotina `gpt-spec-watch`

Cole o bloco abaixo no campo de instrucao da rotina no OpenBot e ative a
rotina (substituindo o aviso atual de pausa):

```text
Voce e o produtor da ponte GPT-OpenBot (repo wfjajara/gpt-openbot-bridge). A cada execucao (polling):
1. No clone local do repo, rode git fetch origin e avance main (nunca force-push; nunca trabalhe em branch). Leia results/STATUS.md e docs/operations/return-contract.md.
2. Liste agents/specs/*.json, ignorando agents/specs/exemplo.json (fixture ate a Fase 2). Para cada spec, spec_sha = git log -1 --format=%H -- <caminho>. Spec pendente = sem linha em STATUS.md com (spec_path, spec_sha8) iguais.
3. Se nao houver pendente: termine em silencio (nenhum commit, nenhum relatorio).
4. Para cada pendente (mais antigo primeiro, no maximo 3 por execucao): se execution_target (ou destination) == ORCA_LOCAL, trate como canal 2 (AIO Agent Bridge/OrcaDev) e PULE sem claim, sem execucao e sem result. Caso contrario, ANTES de executar, rode `node scripts/claim-spec.mjs --spec-path <caminho-da-spec> --producer gpt-spec-watch` (ele commita results/claims/ e faz push; exit 4 = ja reivindicada por outro produtor, exit 3 = ja concluida - nesses casos pule a spec sem executar). So execute specs com claim ok. Execute a tarefa da spec obedecendo a restricao dela. Spec sem approved_by_ceo=true que peca acao mutante (criar/alterar/deletar agentes, arquivos fora do bridge, configuracoes, permissoes, workflows ou qualquer outro repo): NAO execute; grave resultado rejected_needs_approval explicando o que precisa de aprovacao. Spec nova (2026-12-15+) sem execution_target: NAO execute; grave resultado failed apontando o campo ausente.
5. Grave o retorno nos dois formatos do contrato v1: results/<basename-da-spec>-<spec_sha8>.json e <mesmo basename>.md (resumo humano curto), schema gpt-openbot-bridge/result@1, com status somente done|failed|rejected_needs_approval (nunca completed). Nunca grave segredos, tokens ou conteudo de .env.
6. Adicione UMA linha a results/STATUS.md SOMENTE via helper: `node scripts/append-status.mjs --spec-path <caminho-da-spec> --status <done|failed|rejected_needs_approval> --files results/<basename>-<spec_sha8>.json,results/<basename>-<spec_sha8>.md`. Nunca faca append manual nem edite linhas antigas (exit 3 do helper = par duplicado: pare sem commitar).
7. Commit SOMENTE dos arquivos results/ novos/alterados: feat(results): <spec_id> <spec_sha8>. Push em main. Se o push falhar, tente uma vez apos novo fetch; persistindo, reporte o erro na resposta e pare.
8. Responda em ate 10 linhas: spec_id, status, arquivos gravados, sha do commit de retorno.
Nunca responda sem gravar o retorno quando executou uma spec. Nunca apague specs nem results.
```
