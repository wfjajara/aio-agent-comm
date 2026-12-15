# Resultado — analise-individual-alertas-dependabot-aio-digital-office-2026-12-14

## Resultado

**failed** — a analise individual dos alertas Dependabot nao pode ser executada: a credencial disponivel nao tem permissao de leitura de Dependabot alerts. Nenhuma alteracao foi feita no repositorio `wfjajara/aio-digital-office`.

## Resumo

O objetivo era listar e analisar individualmente os alertas Dependabot abertos. A API de alertas retornou HTTP 403 e a consulta GraphQL retornou `totalCount=0` (resultado inconsistente com o snapshot anterior de 30 alertas, portanto nao confiavel). Sem leitura individual, nao ha inventario, priorizacao nem plano de remediacao baseado em evidencia atual.

## Evidencias

- Coleta: **2026-12-15T00:07:36Z**; repo `wfjajara/aio-digital-office`; `main @ 1199457c247c0ce009ec478b48092290490f420b`.
- `GET /repos/wfjajara/aio-digital-office/dependabot/alerts?state=open&per_page=1` -> **HTTP 403** `{"message":"Resource not accessible by integration"}`.
- `POST /graphql` (`repository.vulnerabilityAlerts`) -> `totalCount = 0`, sem mensagem de erro; nao usado como contagem real.
- `GET /repos/wfjajara/aio-digital-office/vulnerability-alerts` -> **HTTP 204** (Dependabot Alerts habilitado e endpoint legado acessivel).
- Snapshot anterior (2026-12-14T11:36:08Z): 30 alertas abertos (22 high, 8 medium) — **nao** assumido como estado atual.
- Nenhum segredo, token ou conteudo de `.env` foi lido ou gravado. Nenhuma mutacao.

## Pendencias

- Conceder permissao de leitura **Dependabot alerts** (fine-grained) a credencial usada pela ponte, ou fornecer um token/`security_events` com esse escopo, ou uma sessao GitHub autenticada para leitura pela UI.
- Reexecutar esta spec apos a permissao; todos os 30 alertas do snapshot anterior continuam **NAO VERIFICADOS** nesta execucao.
- A correcao dos alertas segue fora de escopo (read-only).
