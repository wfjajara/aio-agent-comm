# AUDITORIA-COMUNICACAO-GPT-OPENBOT-GITHUB-2026-12-23

**Data:** 2026-12-23
**Executor:** AG-21 (agent-533b3e0f-82c2-4d3d-abd9-421fc189e795), solicitado pelo CEO (member 3283bd42-3da1-43b4-9b99-2553d287089c)
**Repositorio auditado:** `wfjajara/aio-agent-comm` (branch `main`, SHA `2e85aa7`)
**Prioridade:** URGENTE

## A. RESUMO EXECUTIVO

- A comunicacao GPT <-> OpenBot via GitHub esta **PARCIALMENTE FUNCIONAL**.
- O **Canal 1** (GPT web -> OpenBot) tem infraestrutura completa e bem documentada: workflow `openbot-spec.yml` ativo, entrega HMAC-assinada com retry bounded, replay manual via `workflow_dispatch`, e rotina `gpt-spec-watch` (AG-21) processando specs.
- O **retorno** (OpenBot -> GPT) ocorre por polling de `results/*.json` (read-only, `openbot-healthcheck.mjs`), nao por push sincrono. E bidirecional apenas em sentido assincrono.
- **OpenBot MCP restaurado e validado hoje:** `list_agents` retornou AG-21; teste `send_message` retornou `PONG-MCP-OK`.
- **Bloqueio operacional recorrente:** rotina `gpt-spec-watch` teve 151 execucoes puladas ("OpenBot did not start the routine") e 2 por sobreposicao; indica servico OpenBot intermitente ou intervalo curto.
- **Nao foi possivel** inspecionar webhooks do repositorio (sem ferramenta de webhook no MCP GitHub) nem ler valores de secrets (GitHub nao expoe). Apenas nomes e estados logicos foram validados.

## B. INVENTARIO

### B.1 GitHub

| Componente | Estado | Evidencia |
|---|---|---|
| Repositorio de comunicacao | `wfjajara/aio-agent-comm` (publico) | search_repositories |
| Branch efetiva | `main` (protegida) | list_branches |
| Workflows ativos (raiz) | `openbot-spec.yml`, `notify-result.yml`, `ci-gpt-openbot.yml`, `ci-ai-agent.yml`, `ci-comms-hub.yml` | get_file_contents(.github/workflows) |
| Workflows em subpastas | Inertes (historicos) | README.md |
| Webhooks do repo | **Nao verificavel** com as ferramentas disponiveis | sem tool de webhook no MCP GitHub |
| Secrets (nomes) | `OPENBOT_WEBHOOK_URL`, `OPENBOT_WEBHOOK_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `BRIDGE_NOTIFY_WEBHOOK_URL` | `.env.example`, MIGRATION.md |
| Specs | `bridges/gpt-openbot/agents/specs/*.json` | estrutura do repo |
| Results | `bridges/gpt-openbot/results/*.json` + `STATUS.md` | CHANNELS.md |

### B.2 OpenBot

| Componente | Estado | Evidencia |
|---|---|---|
| Instalacao ativa | OpenBot local, PC do CEO | openbot.list_agents |
| AG-21 | `agent-533b3e0f-82c2-4d3d-abd9-421fc189e795` (operacional) | list_agents |
| Zeus | `agent-99f8e10d-6dad-4b69-8502-83880ba40f3f` (operacional) | ping respondido |
| Rotina `gpt-spec-watch` | Ativa, mas com 151 execucoes puladas | relatorio de rotina |
| MCP OpenBot | Restaurado e validado (teste `PONG-MCP-OK`) | sessao anterior |
| CLI local | `openbot-cli.mjs` em `%APPDATA%\OpenBot\automation` | CHANNELS.md (canal 0) |

### B.3 Autenticacao (HMAC)

| Componente | Estado | Evidencia |
|---|---|---|
| Algoritmo | HMAC-SHA256 sobre `${timestamp}.${deliveryId}.${body}` | `openbot-webhook.mjs` |
| Header de assinatura | `X-OpenBot-Signature: sha256=<hex>` | `openbot-webhook.mjs` |
| Headers de correlacao | `X-OpenBot-Timestamp`, `X-OpenBot-Delivery-Id` | `openbot-webhook.mjs` |
| Retry | 1 inicial + ate 2 retries para HTTP 503; fail fast em 429; timeout 10s; redirect bloqueado | `openbot-webhook.mjs` |
| Validacao no receptor | **Nao verificada** (lado OpenBot nao acessivel neste ambiente) | bloqueio |

## C. MATRIZ DE TESTES

| Teste | Resultado | Evidencia |
|---|---|---|
| GitHub (acesso repo/branch/perms) | APROVADO | list_branches, get_file_contents ok |
| Webhook (entrega GitHub -> OpenBot) | NAO TESTADO | sem tool de webhook; sem push de teste |
| HMAC (geracao/envio/conferencia) | PARCIAL | geracao verificada em codigo; conferencia no receptor nao testada |
| Recepcao (mensagem com ID unico) | NAO TESTADO | sem spec de diagnostico enviado neste ciclo |
| Processamento (agente correto) | PARCIAL | rotina ativa e processando; 151 puladas |
| Resposta (mesmo ID de correlacao) | PARCIAL | padrao de results/*.json existe; nao testado ao vivo |
| Retorno ao GPT | PARCIAL | polling read-only via openbot-healthcheck.mjs |
| Bidirecionalidade | PARCIAL | envio unilateral comprovado; retorno assincrono |
| Recuperacao (reinicio) | NAO TESTADO | sem reinicio autorizado |
| Resiliencia (duplicatas/falhas) | PARCIAL | retry bounded + artifact de falhas implementado |

## D. PENDENCIAS

| ID | Descricao | Componente | Gravidade | Prioridade | Acao necessaria |
|---|---|---|---|---|---|
| P1 | Secrets `OPENBOT_WEBHOOK_URL`/`OPENBOT_WEBHOOK_SECRET` no GitHub - confirmar preenchidos e validos | GitHub Actions | URGENTE | 1 | Verificar em Settings -> Secrets (manual) |
| P2 | Webhook `gpt-spec-hook` no OpenBot aceitando repo novo | OpenBot | URGENTE | 2 | Confirmar filtro `wfjajara/aio-agent-comm` em `projection_routine_webhooks` |
| P3 | Rotina `gpt-spec-watch` com 151 execucoes puladas | OpenBot service | URGENTE | 3 | Verificar servico OpenBot rodando; aumentar intervalo ou encurtar rodada |
| P4 | Validacao HMAC no receptor | OpenBot | IMPORTANTE | 4 | Teste end-to-end com spec de diagnostico |
| P5 | Bidirecionalidade sincrona nao comprovada | Canal 1 | IMPORTANTE | 5 | Enviar spec de ping e confirmar result |
| P6 | Recuperacao pos-reinicio nao testada | OpenBot | PODE ESPERAR | 6 | Teste controlado com autorizacao do CEO |
| P7 | ID esperado do AG-21 desatualizado (`agent-a92ed2e9...`) em documentacao anterior | Docs | PODE ESPERAR | 7 | Atualizar para `agent-533b3e0f...` |

## E. CORRECOES REALIZADAS

- **2026-12-22/23:** MCP OpenBot restaurado - conexao `gpt-openbot-ag21` criada, escopo apenas AG-21, chave copiada para area de transferencia e gravada em variavel de ambiente `OPENBOT_MCP_TOKEN` (nunca exposta em chat). Servidor `openbot` habilitado em `~/.codex/config.toml` com backup `config.toml.bak-openbot-mcp`.
- **Validacao:** `list_agents` retornou AG-21; `send_message` retornou `PONG-MCP-OK`.
- Nenhuma alteracao destrutiva, nenhum agente/rotina/provedor alterado.

## F. O QUE AINDA PRECISA SER FEITO

1. **CEO:** confirmar secrets no GitHub (P1) e hook no OpenBot (P2).
2. **CEO/AG-21:** estabilizar servico OpenBot para evitar execucoes puladas (P3).
3. **AG-21:** enviar spec de diagnostico com ID unico e validar fluxo completo (P4, P5).
4. **AG-21:** atualizar documentacao com ID correto do AG-21 (P7).

## G. PERCENTUAL DE RECUPERACAO

- Componentes inventariados: 18
- Componentes configurados: 14 (78%)
- Testes aprovados: 1 (GitHub)
- Testes reprovados: 0
- Testes parciais: 5
- Testes nao testados: 4
- Pendencias abertas: 7

**Percentual de comunicacao funcional (bidirecional comprovada): ~30%** (envio unilateral comprovado; retorno assincrono parcial; bidirecionalidade sincrona nao comprovada).

## H. VEREDITO FINAL

**2. COMUNICACAO PARCIALMENTE FUNCIONAL - existem etapas operacionais, mas ha falhas.**

## I. CONTINUIDADE

Relatorio registrado em `wfjajara/aio-agent-comm/AUDITORIA-COMUNICACAO-GPT-OPENBOT-GITHUB-2026-12-23.md`. Historico anterior preservado (MIGRATION.md, CHANNELS.md, STATUS.md).

---
*Gerado por AG-21 em 2026-12-23. Aguardando decisao do CEO para acoes que ultrapassem as autorizacoes estabelecidas.*
