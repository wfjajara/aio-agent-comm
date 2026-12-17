# ADR-0002 — Contrato do Orca adapter (worker supervisionado)

Status: **Proposto** (2026-12-13). Contrato definido antes de implementar;
nenhum codigo nesta ADR. Origem: backlog ("Orca adapter: definir contrato
antes de implementar") e `ARCHITECTURE.md` (extension points).

## Contexto

O Orca expoe supervision de workers via CLI (`orca orchestration`): uma
execucao supervisionada nasce de `run-create`/`run-use` (Run) +
`task-create`, e `worker-start` sobe **um** worker supervisionado
(`--task <id>` ou `--spec/--spec-file`, `--agent <id>` — inclui `opencode` —
`--model`, `--worktree <seletor>`, `--timeout-ms`, `--retry-request <id>`),
devolvendo receipt com dispatch/handle e outcome. O ciclo se observa com
`worker-show`/`worker-read` (saida limitada, `--source transcript|auto`),
encerra com `worker-stop` (fence + para o terminal) ou `worker-abandon`
(fence sem afirmar que parou), e libera recursos com `worker-release`/
`worker-keep-open`. `dispatch` despacha task existente para um terminal;
para adapter supervisionado, a entrada e `worker-start`.

Fatos do CLI que o desenho usa (verificados via `--help` em 2026-12-13):

- `--retry-request <id>`: "replays its result instead of repeating it" — a
  MESMA tentativa pode ser reemitida sem duplicar o start, desde que o host
  ainda guarde o receipt. Start com outcome desconhecido NAO se repete como
  start novo: inspeciona-se (`request-show`/`worker-show`) ou reemite-se com
  o mesmo `--retry-request`.
- `--retry-of <dispatch_id>`: retry explicito de um Dispatch falho — e uma
  decisao nova, nao um replay.
- Receipt perdido/ambiguo tem outcome explicito (ex.: `outcome_unknown`),
  com `stage`/`residualResources`/comandos de recuperacao no JSON.
- Workers podem nao ter terminal; `worker-read --source auto|transcript`
  funciona nos dois casos. Nada de digitar em terminal de worker para
  entregar trabalho: a entrega e o start (`--spec`/`--prompt`), nao `send`.

## Decisao proposta: contrato do adapter

Novo executor `orca` atras da interface Runner existente; nenhuma mudanca
nos contratos v1.0, na policy ou na maquina de estados.

1. **Ponte de mapeamento (1 task bridge = no maximo 1 worker Orca):**
   - Gate de policy inalterado no `submit` (workspace contido, executor,
     operacao, capability). O allowlist de executors passa a poder incluir
     `orca`; `executor_options.agent` (default: agente default do Orca via
     `agent installed`) mapeia para `--agent`.
   - `workspace_dir` absoluto do contrato mapeia para seletor de worktree
     (`path:<dir>` ou `id:<repo>::<path>`). Antes de qualquer start, o
     adapter resolve o worktree alvo e **confirma que o path resolvido e o
     `workspace_dir` canonico**; divergiu, falha fechado sem iniciar nada
     (analogo a verificacao pre-run do OpenCodeRunner).
   - Prompt vai via `--spec-file` temporario do adapter (sem shell, sem
     quoting manual; o arquivo e apagado apos o start). Titulo da task Orca
     deriva de `project_id`/task id para rastreabilidade.
2. **Idempotencia = replay, nunca restart:** o start usa
   `--retry-request bridge:<taskId>` (derivado deterministicamente do id da
   task). Receipt perdido dentro da mesma tentativa: reemite com o MESMO
   `--retry-request` ate o orcamento de tempo da task; nunca um start novo.
   Se o desfecho seguir desconhecido, o resultado e `unknown` (terminal,
   investigacao manual via `request-show`/`worker-show`) — mesma filosofia
   do `UNKNOWN` do nucleo. `--retry-of` fica **fora** do adapter: retry de
   dispatch falho, se um dia existir, sera task bridge nova e explicita.
3. **Ciclo de vida dentro de `run(ctx)`:** `worker-start` uma vez →
   polling de `worker-show` (bounded, dentro de `timeoutMs`) lendo saida via
   `worker-read` (com redact) → estado terminal do worker mapeia para
   `succeeded|failed`; `ctx.signal` abortado (inclui flag de cancelamento
   cross-process do service) → `worker-stop` uma vez → `cancelled`;
   estouro de `timeoutMs` → `worker-stop` + `timeout`. Worker encerrado:
   `worker-release` por padrao (exceto `executor_options.keep_open=true`),
   para nao vazar terminais; o dispatch id/handle vira o `session_id`
   persistido em `sessions/<taskId>.json`.
4. **Capability: v1 somente-leitura.** Um worker Orca roda sob as
   configuracoes do Orca/usuario, nao sob o envelope `OPENCODE_CONFIG_CONTENT`
   do bridge — nao existe verificacao pre-run equivalente. Logo, ate que um
   mecanismo de enforcement verificavel exista, o adapter **recusa**
   `filesystem.access=read_write` e operacao `edit` (falha antes do start,
   com erro explicito), aceitando apenas `inspect`/`run_tests`/`custom` em
   modo `read`. Declarar capacidade sem enforcement efetivo violaria a
   regra "capability declarada != permissao efetiva" do desenho atual.
5. **Eventos e resultado inalterados:** apenas os `task.*` existentes;
   metadados Orca (dispatch id, handle, worktree resolvido) vao no
   `session_id` e, quando uteis, no `error` redactado do resultado final.
   Nenhum evento novo sem extensao/versionamento de contrato proprio.

Fora de escopo da v1 do adapter: coordenacao Run/DAG (`--deps`/`--parent`
do `worker-start` — quem coordena multiplas tasks e uma camada acima do
bridge), servidores pareados/remotos (`--on`/`--environment`), e
`worker-keep-open` como padrao.

## Checklist de verificacao antes de implementar

- [ ] Receipt JSON de `worker-start` (campos de dispatch id/handle/outcome,
      com e sem `--full`) confirmado num worker descartavel em worktree
      scratch — experimento separado e autorizado, nao parte desta ADR.
- [ ] `--retry-request` aceita id arbitrario do chamador e sua janela de
      retencao de receipt no host alvo.
- [ ] Semantica de `--timeout-ms` do `worker-start` (espera do start vs.
      execucao do worker) e combinacao com o timeout do contrato bridge.
- [ ] Estados terminais observaveis via `worker-show`/`worker-read` para
      chat e para terminal (worker sem terminal incluido).
- [ ] Formato de `--model` por agente (opaque provider/model id; OpenCode
      exige worktree existente + CLI verificada nesse host).

## Consequencias

O contrato preserva os invariantes do nucleo (single-shot, fail-closed,
UNKNOWN terminal investigavel) reutilizando a idempotencia nativa do Orca
(replay por `--retry-request`) em vez de inventar retry proprio. O custo e
a restricao honesta da v1: supervisionado porem somente-leitura, ate existir
enforcement de permissao verificavel para workers Orca.
