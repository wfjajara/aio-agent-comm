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
