# Loop GPT (web) — protocolo de leitura/escrita

Como o ChatGPT gratuito participa do loop sem API paga: o GitHub e a caixa
de correio dos dois lados. O GPT escreve specs; o OpenBot devolve results;
o GPT le results. Nenhum conteudo e copiado manualmente entre ferramentas.

## URLs fixas (repo publico, leitura bruta sem login)

- Indice da volta: https://raw.githubusercontent.com/wfjajara/gpt-openbot-bridge/main/results/STATUS.md
- Resumo de um resultado: https://raw.githubusercontent.com/wfjajara/gpt-openbot-bridge/main/results/<basename-da-spec>-<spec_sha8>.md
- JSON do resultado: mesma base com `.json`
- Contrato: https://raw.githubusercontent.com/wfjajara/gpt-openbot-bridge/main/docs/operations/return-contract.md

## Fluxo por rodada

1. GPT abre o STATUS e identifica a ultima linha (spec_id + status).
2. GPT le o `.md` dessa linha (e o `.json` se precisar de evidencia crua).
3. GPT resume para o CEO e propoe a proxima spec (ou declara fim da rodada).
4. Nova spec = arquivo novo em `agents/specs/` via connector do GitHub,
   com push em `main`. O webhook ack valida em segundos; o produtor
   (polling ~3 min + execucao) grava o retorno e commita.
5. CEO so precisa dizer ao GPT: "le o STATUS e continua".

## Campos obrigatorios de uma spec nova

```json
{
  "id": "slug-unico-AAAA-MM-DD",
  "version": 1,
  "created_at": "2026-12-13T00:00:00Z",
  "status": "requested",
  "purpose": "uma frase",
  "request": {
    "title": "titulo curto",
    "task": "o que fazer, ou questions: [...]",
    "restriction": "read-only: nao criar/alterar agentes, arquivos, configuracoes, permissoes ou workflows; retornar apenas relatorio"
  }
}
```

- Padrao e read-only. Acao mutante exige `"approved_by_ceo": true` no JSON
  (decisao do CEO registrada); sem isso o produtor recusa com
  `rejected_needs_approval` (ver contrato).
- Nunca incluir credenciais, tokens ou chaves em spec (vai ao provider do
  modelo no OpenBot e fica em repo publico).

## Prompt-modelo para colar no GPT (uma vez por conversa)

```text
Voce participa de um loop GPT -> GitHub -> OpenBot. Repo: wfjajara/gpt-openbot-bridge (publico).
1) Leia https://raw.githubusercontent.com/wfjajara/gpt-openbot-bridge/main/results/STATUS.md
2) Leia o resumo .md da ultima linha e o .json se precisar de evidencia.
3) Me resuma o resultado em portugues simples e proponha a proxima spec seguindo docs/operations/gpt-loop.md
   (campos id, version, created_at, status, purpose, request{title, task, restriction}; padrao read-only;
   mutante so com approved_by_ceo=true).
4) Ao gerar a spec, crie o arquivo em agents/specs/ e faca commit/push em main. Depois me avise:
   "spec enviada, o retorno aparece no STATUS em alguns minutos".
Nao invente resultados: se o STATUS nao tiver a spec atual, diga que ainda esta pendente.
```

## Vigia local e notificação (latência, sem API paga)

- **Vigia local (Opção B):** `scripts/watch-bridge.mjs` roda agendado no Orca a cada minuto no PC do CEO: faz `git fetch` (não toca na árvore), compara `agents/specs/` × `results/STATUS.md` em `origin/main` e só registra aviso quando há retorno novo ou pendência (com lembrete após 30 min). O log append-only fica no Dropbox operacional (`bridge-watch-notifications.md`); o estado local (ignorado pelo git) evita duplicar avisos. Ele não executa specs nem commita — só detecta e avisa.
- **Notificação imediata (Opção A, preparada):** o workflow `notify-result.yml` dispara a cada push em `results/` e posta no webhook configurado no secret `BRIDGE_NOTIFY_WEBHOOK_URL` (Telegram/Discord/Slack). Sem o secret, ele apenas avisa no log do job e sai — o `STATUS.md` continua sendo a fonte da verdade.
- A redução do intervalo do polling `gpt-spec-watch` (hoje 3 min) é tratada por spec aprovada ao AG-21 (`agents/specs/ajustar-interval-gpt-spec-watch-2026-12-14.json`): só o intervalo muda, instrução e demais rotinas ficam intactas, com readback no retorno.

## Camada API (Opção C — primária quando houver saldo, com fallback)

Com saldo na OpenAI API, a leitura do retorno fica em tempo quase real: o vigia local chama `scripts/openai-bridge.mjs` **uma vez por resultado novo** (modelo padrão `gpt-6-luna`, saída limitada, sem tools/web search), grava `API_SUMMARY` (resumo em português + uso em tokens) no mesmo log do Dropbox e o loop GitHub segue intacto para a execução no OpenBot. Sem chave, com saldo esgotado (`429 credit_balance_exhausted`) ou qualquer falha, o vigia grava `API_FALLBACK reason=...` e o comportamento anterior (linha crua do resultado) é mantido — **o GitHub continua sendo a verdade e nada quebra**.
- Chave só no `.env` local (ignorado) ou env do processo: `OPENAI_API_KEY`, `BRIDGE_API_MODEL`, `BRIDGE_API_MAX_OUTPUT_TOKENS`. Este repo é público: nunca commitar chave real.
- Guardas recomendados na conta: créditos pré-pagos apenas, auto-recharge desligado, hard spend limit mensal (ex.: US$ 5) e alertas de gasto. Estimativa medida no uso real da ponte: rodada típica (4k in / 0,8k out) ≈ US$ 0,001–0,007 conforme o modelo econômico — US$ 5 pré-pagos duram de centenas a milhares de rodadas.
- Teste manual rápido: `npm run api:ping` (sem chave imprime o fallback esperado, sem custo).

## Limites honestos

- GPT gratuito nao dispara webhooks nem roda em background: quem escreve a
  spec e o GPT via connector na conversa aberta; a leitura do retorno
  acontece na proxima mensagem/conversa do CEO.
- Se o connector de escrita do GPT nao estiver disponivel, o fallback e o
  Orca-comandante (`docs/operations/orca-commander.md`) commitar a spec — 
  o caminho da volta e o mesmo.

## Execucao aguardando (Orca) + ping no Telegram (2026-12-14)

- Nao e mais preciso o CEO encaminhar o link da spec ao Orca: a automacao
  **Bridge executor** do Orca (a cada 10 min) detecta spec nova, executa dentro
  dos guardrails (read-only na hora; mutante apos 15 min se o OpenBot nao
  executar; mutante sem aprovacao vira `rejected_needs_approval`) e grava o
  retorno `result@1` em `results/` + STATUS. Detalhes em
  `docs/operations/orca-executor.md`.
- Cada conclusao tambem dispara ping no Telegram do CEO (workflow
  `notify-result.yml` + secrets `TELEGRAM_*`; ativacao uma vez via
  `scripts/setup-telegram-notify.ps1`). Recebido o ping, basta abrir o GPT e
  pedir para ler o STATUS — o GPT web nao tem push proprio.
