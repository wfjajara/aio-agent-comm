# ADR-0001 — Transporte relay assinado HMAC (fronteira cross-bridge)

Status: **Proposto** (2026-12-13). Sem merge de codigo nesta ADR; decisao de
desenho para quando o relay for implementado. Origem: backlog A2 (revisao de
arquitetura 2026-12-13).

## Contexto

`ARCHITECTURE.md` lista relay/webhooks como extensao futura, fora do v0.1
(local-first, sem servidor). O repo irmao `gpt-openbot-bridge` ja implementa
esse transporte em `scripts/openbot-webhook.mjs`:

- Assinatura HMAC-SHA256 sobre `"<timestamp>.<deliveryId>.<body>"`, digest hex,
  header `X-OpenBot-Signature: sha256=<hex>` (+ `X-OpenBot-Timestamp` e
  `X-OpenBot-Delivery-Id`); assinatura regerada a cada tentativa.
- Config fail-closed: URL HTTPS obrigatoria, sem credencial embutida, segredo
  somente via env (`OPENBOT_WEBHOOK_URL`/`OPENBOT_WEBHOOK_SECRET`).
- Timeout de 10s por tentativa; HTTP 200/202 = aceito; HTTP 429 falha rapido
  (protege a quota compartilhada, sem retry); HTTP 503 retenta no maximo 2x
  (delays 1s/2s) reusando o mesmo `deliveryId`; demais status falham.
- Coberto por testes no irmao (200/202, 429, retry 503 ate aceitar, parada
  apos 3 tentativas, 400); vetor HMAC exato ainda pendente la tambem.

## O conflito

Este bridge adota **execucao single-shot**: nenhum layer retenta uma task;
`UNKNOWN` e terminal e deve ser investigado, nunca reexecutado cegamente
(`ARCHITECTURE.md`, secao State machine). O transporte irmao retenta entregas
em 503. Adotar o irmao sem resolver essa diferenca criaria duas semanticas de
retry conflitantes no estate.

## Decisao proposta

Resolver por **separacao de camadas**: retry de *transporte* nao e retry de
*execucao*.

1. **Execucao continua single-shot, sem excecao.** O nucleo (contratos,
   policy, service, runners) nao muda: task executada uma unica vez, resultado
   terminal nunca reenviado por retry de execucao.
2. **Retry so na borda de entrega**, e apenas porque a entrega e uma
   notificacao assinada e idempotente por `deliveryId`: retentar o POST em
   503 nao reexecuta agente nenhum; o receptor deduplica por `deliveryId`.
   Teto herdado do irmao: maximo 3 tentativas totais, so em 503, 429
   fail-fast, timeout por tentativa.
3. **Relay e porta de egress separada, nao um Runner.** Runner executa task;
   relay transporta eventos/resultados ja concluidos. Misturar os dois
   confundiria receipt de entrega com resultado de execucao e enfraqueceria o
   invariante single-shot. Modelo futuro: interface Relay/Notifier propria,
   consumindo o event/result contract v1.0, fora do caminho `execute()`.

Alternativas consideradas: (B) nao adotar relay (status quo local-first —
seguro, mas sem wakeup remoto); (C) escrever transporte proprio do zero
(duplicacao do esquema ja testado no irmao). Recomendada: (A) adotar o esquema
do irmao como referencia, nas condicoes abaixo.

## Condicoes antes de implementar

- **Receptor**: dedupe persistente por `deliveryId` (duplicata ja processada
  responde 2xx sem reprocessar), janela de tolerancia para o timestamp,
  comparacao da assinatura em tempo constante.
- **Payload**: somente eventos/resultados dos contratos v1.0, com saida ja
  redactada; nunca prompt bruto, segredo ou credencial. Receipt de entrega e
  metadado de transporte persistido a parte — nao altera o resultado terminal
  da task (qualquer `task.*` novo exige extensao de contrato/versionamento).
- **Segredo**: somente via env, HTTPS-only, sem credencial embutida (reusar os
  guards do irmao), redaction em logs/erros.
- **Vetor de teste**: vetor HMAC exato conhecido (segredo, timestamp,
  deliveryId e body fixos) cobrindo geracao e verificacao.
- **Operacao**: transporte correto nao significa canal no ar. O irmao registrou
  divergencia entre o segredo HMAC da rotina OpenBot e o secret do GitHub
  Actions (`results/corrigir-secret-webhook-openbot-2026-12-13-*.md`, bloqueado
  sem acesso ao UI). Go-live de um relay exige runbook de sincronizacao de
  segredo sem exposicao de valores, com evidencia de aceitacao (200/202) e
  receipt no receptor antes de declarar o canal homologado.

## Consequencias

Nenhuma mudanca de codigo ou contrato agora. Quando implementado, o retry fica
confinado ao adapter de relay (bounded, so-503, idempotente por deliveryId) e
o nucleo permanece single-shot; a fronteira entre "entregar uma notificacao"
e "executar uma task" fica explicita em vez de implicita.
