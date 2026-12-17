# Executor aguardando no Orca — specs executadas sem o CEO encaminhar link

Desde 2026-12-14 o loop deixou de depender do CEO colar o link da spec no chat:
uma automacao do Orca (**Bridge executor (gpt-openbot-bridge)**, a cada 10 min)
atua como **executor local do canal 2 (ORCA_LOCAL)** no repo
`gpt-openbot-bridge` ate o retorno direto do AIO Agent Bridge estar ligado ao GPT.
Ele le `agents/specs/`, executa somente specs ORCA_LOCAL dentro dos guardrails
abaixo e grava o retorno `result@1` no contrato do produtor OpenBot
(`docs/operations/return-contract.md`). Antes, esse papel era do vigia horario
read-only (7434cffc), substituido por este executor.

O retorno do canal 2 NAO e escrito a mao pelo executor: a task roda via
`ai-agent-bridge` (destino `ORCA_LOCAL`, com `source_spec`) e o adaptador
`ai-agent-bridge/scripts/export-gpt-result.mjs --bridge-repo <este-repo>`
gera o par `.json`/`.md` e a linha do STATUS pelo helper
`scripts/append-status.mjs` (idempotente, redigido). O executor apenas faz o
commit/push do que o adaptador gerou.

## Separacao de canais (regra primeiro)

- **Canal 2 (ORCA_LOCAL / OrcaDev / AIO Agent Bridge):** este executor Orca.
  Processa somente specs com `execution_target` (ou `destination`) = `ORCA_LOCAL`.
  O contrato/receiver/retorno direto do canal 2 vive em
  `C:\Users\WFJA\orca\projects\ai-agent-bridge` (`docs/operations/return-contract.md`).
  O retorno voltado ao GPT usa `results/` deste repo, mas SEMPRE via adaptador
  `export-gpt-result.mjs` (envelope de retorno -> `result@1` + `.md` + STATUS).
- **Canal 1 (OpenBot):** `gpt-spec-watch` processa apenas as demais specs
  (ex.: `OPENBOT_DIRECT`). Specs ORCA_LOCAL pertencem ao canal 2: o
  `gpt-spec-watch` deve pular sem claim/execucao/result, e `scripts/claim-spec.mjs`
  recusa claim ORCA_LOCAL por padrao (fail-closed, exit 4). Operador controlado
  do canal 2 que precisar usar o ledger precisa de dupla trava:
  `--allow-orca-local` + `CLAIM_ALLOW_ORCA_LOCAL=1` no ambiente.

## Quem executa o que (sem corrida)

| Situacao | Quem executa |
|---|---|
| Spec ORCA_LOCAL **read-only** (auditoria, inspecao, testes sinteticos/documentais) | Orca (canal 2) executa **na hora** em que detecta |
| Spec ORCA_LOCAL **mutante aprovada** (`approved_by_ceo: true`) | Orca (canal 2) executa dentro da restricao; canal 1 nao disputa |
| Spec ORCA_LOCAL **mutante sem aprovacao** | Orca grava `rejected_needs_approval` (nao executa a mutacao); o GPT ve o porque no STATUS |
| Spec `OPENBOT_DIRECT` ou roteamento legado OpenBot | Canal 1 (`gpt-spec-watch`); este executor Orca pula silenciosamente |
| Ack imediato de recebimento | Webhook `gpt-spec-hook` (validacao apenas; nunca escreve repo) |

Anti-corrida: antes de escrever um result, o executor rele o `STATUS.md` de
`origin/main` apos novo fetch; se a spec ja deixou de ser pendente, ele pula.
Push rejeitado -> fetch + ff-only + recheck + 1 retry.

Cadencia e overlap (licao de 2026-12-14): a 5 min, dispatches sobrepostos
mataram turnos do executor antes do commit (`dispatch_failed`). Por isso a
cadencia atual e **10 min**, **1 spec ORCA_LOCAL por run** (a mais antiga) e
commit imediato apos gravar o result. Se um turno mesmo assim for interrompido,
o proximo run encontra a arvore suja **somente** em `results/` (par + linha no
STATUS de uma execucao interrompida): nesse caso ele valida o par (JSON
parseia, sem segredos, linha do STATUS confere) e completa o commit/push em
vez de parar - qualquer outra sujeira continua sendo parada total.

## Guardrails do executor (resumo operacional)

1. Clone fixo `C:\Users\WFJA\orca\projects\gpt-openbot-bridge`; `git fetch` +
   `git pull --ff-only origin main`. Árvore suja com mudança alheia → parar e
   reportar, sem tocar em nada. Nunca force-push, nunca branch de trabalho.
2. Pendente = par (`spec_path`, `spec_sha8`) ausente no `results/STATUS.md`
   com `execution_target`/`destination` = `ORCA_LOCAL` (`exemplo.json` e fixture
   e nunca conta). Max. 1 spec ORCA_LOCAL por run, a mais antiga primeiro.
3. Mutação **fora deste repo** (outros repos, settings do GitHub, configuração/GUI
   do OpenBot, páginas do Notion) só com `approved_by_ceo: true` **e** alvo
   explicitamente nomeado na spec. GUI/UI travada por timeout ou alvo incerto →
   result `failed` com evidência; nunca editar banco local na base da suposição.
4. Result = task executada no `ai-agent-bridge` (destino `ORCA_LOCAL`,
   `source_spec.spec_path/spec_sha/spec_id`) e exportada pelo adaptador:
   `node scripts/export-gpt-result.mjs <taskId> --bridge-repo C:\Users\WFJA\orca\projects\gpt-openbot-bridge`.
   O adaptador grava o par `.json`/`.md` (schema `gpt-openbot-bridge/result@1`)
   e a linha única no STATUS via `scripts/append-status.mjs`. Commit **somente**
   de `results/`: `feat(results): <spec_id> <spec_sha8>`, push em `main`.
   Nunca escrever/appendar o par ou o STATUS à mão no executor Orca.
5. **Encoding do STATUS é UTF-8 sem BOM.** Nunca PowerShell `Out-File` padrão
   (UTF-16LE) — foi esse bug do produtor anterior que colou `\0` entre caracteres
   e linhas em 2026-12-14 (normalizado no mesmo dia). A escrita fica com o
   helper `scripts/append-status.mjs` chamado pelo adaptador.
6. Se a spec indicar explicitamente uma página do Notion, o executor anexa uma
   seção curta de execução nela quando a ferramenta estiver disponível; falha do
   Notion nunca bloqueia o result — fica registrada na evidência.
7. Nunca segredos em spec/result/commit/log/resposta. Nunca editar specs,
   nunca apagar specs/results.

## Ping de conclusão (Telegram)

O GPT web não tem push (limitação da plataforma): ele lê o STATUS quando o CEO
abre a conversa. Para não depender de memória, todo push em `results/`
dispara `.github/workflows/notify-result.yml`, que envia um ping para o
Telegram do CEO via bot (secrets `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID`;
fallback: webhook genérico `BRIDGE_NOTIFY_WEBHOOK_URL`; sem nenhum canal,
warning limpo e o STATUS segue fonte da verdade).

Ativação (uma vez, ~2 min, pelo CEO): criar bot no @BotFather, mandar "oi"
para ele, rodar `scripts/setup-telegram-notify.ps1` (pede o token com digitação
oculta, grava os secrets, manda teste) — passo a passo no cabeçalho do script.
O token nunca passa pelo chat nem por arquivo do repo.

Fluxo resultante para o CEO: manda a tarefa no GPT → ping no celular a cada
conclusão → abre o GPT e pede "lê o STATUS e continua" (ver `gpt-loop.md`).
