# Executor aguardando no Orca — specs executadas sem o CEO encaminhar link

Desde 2026-12-14 o loop deixou de depender do CEO colar o link da spec no chat:
uma automação do Orca (**Bridge executor (gpt-openbot-bridge)**, a cada 10 min)
fica aguardando novas specs em `agents/specs/`, executa dentro dos guardrails
abaixo e grava o retorno `result@1` — o mesmo contrato do produtor OpenBot
(`docs/operations/return-contract.md`). Antes, esse papel era do vigia horário
read-only (7434cffc), substituído por este executor.

## Quem executa o quê (sem corrida)

| Situação | Quem executa |
|---|---|
| Spec **read-only** (auditoria, inspeção, testes sintéticos/documentais) | Orca executa **na hora** em que detecta |
| Spec **mutante aprovada** (`approved_by_ceo: true`) | Orca aguarda **15 min** (chance do OpenBot `gpt-spec-watch`); se ninguém executou, Orca executa dentro da restrição |
| Spec **mutante sem aprovação** | Orca aguarda 15 min e então grava `rejected_needs_approval` (não executa a mutação) — o GPT vê o porquê no STATUS |
| Ack imediato de recebimento | Webhook `gpt-spec-hook` (validação apenas; nunca escreve repo) |

Anti-corrida: antes de escrever um result, o executor relê o `STATUS.md` de
`origin/main` após novo fetch; se a spec já deixou de ser pendente (OpenBot
executou), ele pula. Push rejeitado → fetch + ff-only + recheck + 1 retry.

Cadência e overlap (lição de 2026-12-14): a 5 min, dispatches sobrepostos
mataram turnos do executor antes do commit (`dispatch_failed`). Por isso a
cadência atual é **10 min**, **1 spec por run** (a mais antiga) e commit
imediato após gravar o result. Se um turno mesmo assim for interrompido, o
próximo run encontra a árvore suja **somente** em `results/` (par + linha no
STATUS de uma execução interrompida): nesse caso ele valida o par (JSON
parseia, sem segredos, linha do STATUS confere) e completa o commit/push em
vez de parar — qualquer outra sujeira continua sendo parada total.

## Guardrails do executor (resumo operacional)

1. Clone fixo `C:\Users\WFJA\orca\projects\gpt-openbot-bridge`; `git fetch` +
   `git pull --ff-only origin main`. Árvore suja com mudança alheia → parar e
   reportar, sem tocar em nada. Nunca force-push, nunca branch de trabalho.
2. Pendente = par (`spec_path`, `spec_sha8`) ausente no `results/STATUS.md`
   (`exemplo.json` é fixture e nunca conta). Máx. 3 specs por run, mais antiga primeiro.
3. Mutação **fora deste repo** (outros repos, settings do GitHub, configuração/GUI
   do OpenBot, páginas do Notion) só com `approved_by_ceo: true` **e** alvo
   explicitamente nomeado na spec. GUI/UI travada por timeout ou alvo incerto →
   result `failed` com evidência; nunca editar banco local na base da suposição.
4. Result = par `.json`/`.md` + **uma** linha nova no STATUS (append-only),
   schema `gpt-openbot-bridge/result@1`, commit **somente** de `results/`:
   `feat(results): <spec_id> <spec_sha8>`, push em `main`.
5. **Encoding do STATUS é UTF-8 sem BOM.** Nunca PowerShell `Out-File` padrão
   (UTF-16LE) — foi esse bug do produtor anterior que colou `\0` entre caracteres
   e linhas em 2026-12-14 (normalizado no mesmo dia). Append sempre via python/node.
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
