# roster-openbot-inventory-2026-12-13 — 92f6b3c9

## Resultado

**done** — inventario read-only entregue. 18 instancias mapeadas, os 8 agentes do
roster AIO confirmados (1 cada, sem duplicata), rotinas `gpt-spec-hook` e
`gpt-spec-watch` ambas ativas. Nada foi criado, alterado ou pausado; nenhum segredo lido.

## Resumo

### 1) Instancias existentes (openbot.list_agents + read_agent)

| # | Agente | ID (curto) | Modelo | Skills | Rotinas | Estado |
|---|---|---|---|---|---|---|
| 1 | AG-01 AIO Digital CEO | 0512d340 | opencode/nemotron-3.5-lightning-free | 1 | 1 | ready |
| 2 | AG-02 Chief of Staff | 9391058a | opencode/big-pickle | 1 | 1 | ready |
| 3 | AG-04 Chief Solution Architect | e6fbad16 | opencode/big-pickle | 1 | 1 | ready |
| 4 | AG-08 Program & Project Mgmt | ddc7b0dc | opencode/big-pickle | 1 | 1 | ready |
| 5 | AG-09 Document Reconciliation | 7ed10491 | openrouter/free | 1 | 1 | ready |
| 6 | AG-17 Independent Assurance | ebe72e02 | opencode/big-pickle | 1 | 1 | ready |
| 7 | AG-21 GitHub Integration | 86cc7020 | opencode/mimo-v2.6-flash-free | 3 | 2 | working (esta execucao) |
| 8 | AG-ORCH Central Orchestrator | 421b6021 | opencode/big-pickle | 3 | 1 | ready |
| 9 | Telegram Orchestrator | f8ac3397 | opencode/big-pickle | 0 | 0 | ready |
| 10 | Bug Fixer | 064904a0 | openrouter/free | 2 | 0 | ready |
| 11 | Scope Writer | 2f81c705 | openrouter/free | 9 | 0 | ready |
| 12 | Change Reviewer | fc9c4273 | openrouter/free | 3 | 0 | ready |
| 13 | Research Desk | ee85de6b | openrouter/free | 2 | 0 | ready |
| 14 | Dr. Eggbot | 8ca9ca69 | openrouter/free | 23 | 2 | ready |
| 15 | Dropbox Steward | 710b148c | openrouter/free | 14 | 20 | ready |
| 16 | Box Steward | 79447cb9 | openrouter/free | 2 | 2 | ready |
| 17 | Notion Steward | a113e713 | opencode/deepseek-v4-pro | 3 | 9 | ready |
| 18 | Google Drive Steward | 438c9262 | opencode/big-pickle | 1 | 2 | ready |

Nomes de modelo exatamente como reportados por `read_agent`; nenhum numero de versao
de build e exposto pela API.

### 2) Os oito agentes previamente registrados/validados

**Confirmados, 1 instancia cada:** AG-01, AG-02, AG-04, AG-08, AG-09, AG-17, AG-21,
AG-ORCH. Nenhum dos oito ausente. A lista historica corresponde ao estado atual.

### 3) Skills, ferramentas e permissoes (somente metadados)

- **MCP:** as 18 instancias recebem os mesmos 5 servidores — `dropbox`, `composio`,
  `notion`, `computer_use`, `github`.
- **Permissoes:** `access=full` e Computer Use ativo em todas as 18.
- **Skills:** contagens na tabela acima; Dr. Eggbot concentra 23 (inclui skills de
  auditoria/handoff que tambem estao instaladas em outros agentes).
- Nenhum token, secret, variavel de ambiente ou dado privado foi lido.

### 4) Comparacao com o roster institucional

| Categoria | Itens |
|---|---|
| Correspondencia confirmada | Os 8 agentes AIO (linha unica cada) |
| Correspondencia provavel | Telegram Orchestrator, Bug Fixer, Scope Writer, Change Reviewer, Research Desk, Dr. Eggbot (funcoes utilitarias, fora do mandato AIO) e os 4 Stewards |
| Lacunas | Nenhuma do roster AIO sem instancia |
| Conflitos | Nenhum conflito de identidade; skills duplicadas entre instancias (ver 5) |

### 5) Ausentes e duplicatas

- **Ausentes:** nenhum agente do roster AIO.
- **Duplicatas de agente:** nenhuma.
- **Duplicatas de skill (metadado, nao alterado):** "Auditoria de tres drives"
  (AG-09 + Dr. Eggbot), "Auditoria read-only de agentes" (AG-17 + Dr. Eggbot),
  "Trilha de evidencias" (AG-04 + AG-02), "Pausa e reativacao segura de rotina AG-21"
  (AG-21 + Dr. Eggbot). Nada foi renomeado ou excluido.

### 6) Estado das rotinas da ponte (sem alteracao)

| Rotina | Estado | Detalhe |
|---|---|---|
| `gpt-spec-hook` | **ativa** | webhook `agent.spec.updated`, filtro `wfjajara/gpt-openbot-bridge`, lastRun `succeeded` 2026-12-13T23:43:34Z |
| `gpt-spec-watch` | **ativa** | intervalo 3 min, lastRun iniciado 2026-12-14T00:04:14Z (esta execucao) |

### 7) Limitacoes de acesso/visibilidade

- `list_agents` expoe apenas `ready`/`working`: nao ha campo visivel de
  pausado/desabilitado/rascunho para afirmar o contrario.
- Sem numero de versao de modelo nem dados de quota/uso por agente.
- Conteudo de permissoes alem de nivel (`full`) e de Computer Use nao e exposto.
- Itens marcados como "nao verificavel" acima nao foram preenchidos por inferencia.

## Evidencias

- `openbot.list_agents` (18 instancias, 2026-12-14T00:05Z)
- `openbot.read_agent` por instancia (modelo, skills, MCP, acesso, rotinas)
- `openbot.list_routines` (gpt-spec-watch e gpt-spec-hook com estados acima)

## Pendencias

1. Nenhuma acao corretiva foi executada (a spec e READ-ONLY): duplicatas de skill e
   qualquer consolidacao de roster dependem de pedido/autorizacao separados.
2. Numero de versao dos modelos continua nao verificavel pela API atual.
