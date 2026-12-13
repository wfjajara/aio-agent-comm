# Homologacao da comunicacao GPT <-> GitHub <-> OpenBot (2026-12-13)

Relatorio de diagnostico e homologacao do fluxo bidirecional do projeto AIO Digital Office
(repo `wfjajara/gpt-openbot-bridge`, agente AG-21 — GitHub Integration & Communication Agent,
rotinas `gpt-spec-hook` e `gpt-spec-watch`).

Fluxo esperado: GPT -> GitHub -> OpenBot -> Agente -> Resultado -> GitHub -> GPT.

Este documento registra a **Fase 1 (auditoria read-only)** executada em 2026-12-13 a pedido do CEO,
as evidencias, a causa raiz do HTTP 401 e o plano de correcao (Fase 3) **ainda nao aplicado** —
qualquer alteracao em secret, workflow, endpoint ou rotina depende de autorizacao especifica do CEO.
Nenhum valor de credencial consta aqui (somente nomes de variaveis, presenca e datas).

## Estado em 2026-12-13

- `gpt-spec-watch` **ativa** (polling a cada 3 min) com a instrucao do apendice de
  `docs/operations/return-contract.md`; banco local `active=1` desde 2026-12-13T17:45:06Z.
- `gpt-spec-hook` **ativa** (`active=1`), evento `agent.spec.updated`.
- Secret `OPENBOT_WEBHOOK_URL` corrigido em 2026-12-13T17:47:59Z a partir da rotina
  (host `signal.openbot.run`, URL de 75 caracteres; valor completo nao registrado aqui).
- Secret `OPENBOT_WEBHOOK_SECRET` presente desde 2026-11-30T23:50:20Z, mas **divergente**
  do valor atual da rotina (ver causa raiz).
- Retorno via polling provado em 2 ciclos completos no mesmo dia (ver evidencias).

## Fase 1 — auditoria tecnica read-only: respostas

| # | Pergunta | Resposta |
|---|---|---|
| 1 | Endpoint receptor | `https://signal.openbot.run<path>` (75 chars no total; host conferido no banco local do OpenBot e no secret do GitHub) |
| 2 | Metodo HTTP | `POST` |
| 3 | Payload | JSON `{type:"agent.spec.updated", occurredAt, data:{repository, path, commit, spec}}` (<= 64 KiB no emissor; receptor aceita <= 512 KiB) |
| 4 | Autenticacao | Assinatura HMAC obrigatoria no receptor |
| 5 | HMAC | Sim: `HMAC-SHA256(secret)` sobre `"<timestamp>.<deliveryId>.<body>"`, digest hex, header `X-OpenBot-Signature: sha256=<hex>` |
| 6 | Mesmo contrato nos dois lados? | **Sim, identico.** A doc do receptor ("How to sign a request", UI do OpenBot) usa exatamente o mesmo calculo, os mesmos headers (`X-OpenBot-Timestamp`, `X-OpenBot-Delivery-Id`, `X-OpenBot-Signature`) e manda guardar o secret em `OPENBOT_WEBHOOK_SECRET` no emissor |
| 7 | Nomes de variaveis | `OPENBOT_WEBHOOK_URL` / `OPENBOT_WEBHOOK_SECRET` — identicos em workflow, GitHub Secrets e doc do OpenBot |
| 8 | Secrets configurados? | Sim, ambos presentes (URL: 2026-12-13T17:47:59Z; SECRET: 2026-11-30T23:50:20Z). Valores write-only no GitHub, nao exibidos |
| 9 | Receptor ativo/acessivel? | Sim — responde HTTP em segundos a partir dos runners (erro de aplicacao, nao de rede) |
| 10 | AG-21 apto? | Sim — modelo `opencode/nemotron-3.5-lightning-free`; executa o polling (runs `succeeded` em 2026-12-13, ex. 18:52Z/18:58Z) e produziu os results commitados |
| 11 | Bloqueio de rede/permissao? | Nenhum evidenciado |
| 12 | Onde falha? | Na **autenticacao** do receptor, antes de criar receipt ou acionar a rotina |

Implementacao conferida em `.github/workflows/openbot-spec.yml` (emissor) e
`scripts/openbot-webhook.mjs` (`getWebhookConfig` + `postSignedEvent`), contra a doc do receptor na UI.

## Evidencias

- Run `49143991984` (push da spec `confirmar-comunicacao-openbot-2026-12-13`, commit
  `02df0233abbae9e871951a3222af529a4c0e6bf7`): workflow concluiu, entrega rejeitada com
  **HTTP 401; attempts: 1**; artifact `openbot-failed-events.json` preservado com o erro por spec.
- Dispatch manual `49142760144` (2026-12-13T17:48Z, apos a correcao da URL): mesmo HTTP 401 —
  a requisicao alcanca o receptor correto, mas a assinatura e rejeitada.
- Banco local do OpenBot (leitura): `projection_webhook_receipts` com total 5, **0 desde 13/12**
  (todos de 2026-11-30, probes locais); runs da `gpt-spec-hook`: apenas 1 registro (2026-11-30,
  probe local) — o webhook do GitHub nunca acionou a rotina.
- Webhook da rotina: criado 2026-11-30T23:32:30Z, atualizado 2026-11-30T23:32:44Z (sem rotacao
  posterior); secret armazenado cifrado no banco local.
- Retorno via polling **verificado**: `diagnostico-loop-2026-12-13` done 17:50:29Z (commit
  `4b82d7c`) e `confirmar-comunicacao-openbot-2026-12-13` done 18:05:00Z (commit `0434045`),
  ambos com par result@1 (`.json`+`.md`) + linha no `results/STATUS.md` commitados pelo produtor.
- CI verde em `main` (`Test OpenBot bridge`, ex. run `49144589060`).

## Causa raiz do HTTP 401

**Divergencia de valor do secret de assinatura.** O secret atual da rotina `gpt-spec-hook`
(inserido na criacao em 2026-11-30 e nao rotacionado desde entao) difere do valor gravado no
GitHub Actions secret `OPENBOT_WEBHOOK_SECRET` (2026-11-30T23:50:20Z), que nunca foi aceito
pelo receptor. Comprovado por eliminacao: endpoint, metodo, payload, headers, esquema HMAC e
nomes de variaveis conferem nos dois lados; a rejeicao ocorre na verificacao da assinatura,
antes de qualquer receipt/rotina.

## Classificacao atual (Fase 6, preliminar)

| Etapa | Estado |
|---|---|
| GPT -> GitHub (specs) | **TESTADO / VERIFICADO** |
| GitHub -> OpenBot (webhook `gpt-spec-hook`) | **IMPLEMENTADO, NAO VERIFICADO** (HTTP 401 na autenticacao) |
| OpenBot polling (`gpt-spec-watch`) -> AG-21 -> GitHub (retorno) | **TESTADO / VERIFICADO** (2 ciclos completos em 2026-12-13) |
| GitHub -> GPT (consulta ao `results/STATUS.md`) | **VERIFICADO** (repo publico, leitura via URL raiz) |
| **HOMOLOGADO** | **NAO** — perna do webhook pendente + repeticao completa apos a correcao |

## Fase 3 — plano de correcao proposto (aguarda autorizacao do CEO)

Correcao minima, sem mudanca de codigo/workflow:

1. **Opcao A (preferida, sem rotacao):** obter o secret de assinatura atual da rotina
   `gpt-spec-hook` na sessao/UI do OpenBot e regravar exatamente esse valor no secret
   `OPENBOT_WEBHOOK_SECRET` do GitHub (via clipboard, sem exibir o valor no chat nem em log).
2. **Opcao B (se a UI nao revelar o valor):** regenerar o secret na rotina e gravar o novo
   valor no GitHub. Rotaciona a credencial — o valor antigo deixa de valer (so o GitHub
   Actions consome esse secret, e o valor atual ja nao funciona).

- **Efeito esperado:** entregas passam a ser aceitas (HTTP 200/202), receipt criado no
  receptor e run da `gpt-spec-hook` acionada (ack de validacao do AG-21, sem escrita no repo —
  por desenho do contrato, o webhook so valida; quem produz `results/` e o polling).
- **Riscos:** janela curta de webhook indisponivel durante a troca (ja esta indisponivel
  hoje por 401); o polling e os Stewards nao sao afetados. Risco de copia incorreta mitigado
  pelo teste imediato da Fase 4.
- **Reversao:** na Opcao A, o receptor nao muda — basta regravar o valor anterior no GitHub
  (ou repetir o procedimento a partir da UI). Na Opcao B, reverter = regenerar novamente e
  regravar. Nenhum outro sistema consome esse secret.

## Fase 4 — teste controlado apos a correcao (a executar)

Com um identificador unico de diagnostico, comprovar: (1) envio pelo GPT/GitHub;
(2) Actions processa; (3) OpenBot **aceita** a entrega (log `OpenBot accepted ... HTTP 202`);
(4) AG-21 identifica a requisicao; (5) executa; (6) produz resultado; (7) resultado retorna ao
GitHub; (8) `results/STATUS.md` registra; (9) o GPT consulta o resultado. Sucesso do job do
Actions, isoladamente, nao e prova de entrega (o job e best-effort por desenho: falhas viram
artifact, nao job vermelho).

## Fases restantes

- **Fase 2 (rotinas/agente):** parcialmente verificada nesta auditoria (hook ativa mas sem
  receipts via GitHub; watch ativa e produzindo; AG-21 executando). Auditoria detalhada de
  permissoes/ferramentas do agente fica como proxima etapa apos a Fase 4.
- **Fase 5 (contrato de retorno):** ja implementado — `docs/operations/return-contract.md`
  (result@1 + indice append-only em `results/STATUS.md`); 2 ciclos `done` registrados.
- **Fase 6 (homologacao):** declarar SOMENTE apos a Fase 4 verde e repetida, com as
  evidencias acima.
- **Fase 7 (ecossistema de agentes):** pos-homologacao; nao criar agentes nem alterar os
  existentes sem plano aprovado.

## Registro

- 2026-12-13: auditoria read-only (Fase 1) executada e reportada ao CEO; nenhuma credencial,
  workflow ou rotina alterado nesta fase.
- 2026-12-13: este relatorio e a atualizacao do `backlog.md` registrados a pedido do CEO
  (opcoes 1+2), encerrando a fase somente-leitura.
