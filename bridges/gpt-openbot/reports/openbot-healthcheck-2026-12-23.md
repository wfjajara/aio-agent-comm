# AIO OpenBot Healthcheck - 2026-12-23

- Gerado (UTC): 2026-12-23T03:10:49.546Z
- STATUS GERAL: **FAIL** (exit 2)
- Spec: agents/specs/aio-openbot-healthcheck-2026-12-16.json@a44b7614 (v2)
- Commit do prototipo no momento da execucao: 2d5ecc79
- Envio de mensagens: **desativado** (prototipo somente-leitura; dedupe sobre evidencia existente)

## Resumo executivo

CLI local disponivel: sim. Agentes verificados por resposta propria: 1/10. Parciais (ping enviado, resposta pendente): 8. Coordenador evidenciado: 1.

## Matriz dos dez agentes

| Agente | ID | Presenca ao vivo | Local Scripts (CEO / tecnico) | Comunicacao | Estagios | Dedupe |
|---|---|---|---|---|---|---|
| AG-01 | agent-0512d340-7f34-41af-9b5b-eaad34e7a7f8 | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | PARTIAL_SENT_QUEUED_REPLY_PENDING | CREATED,SENT,ACKED,QUEUED,RESULT_WRITTEN | SKIP_ALREADY_SENT_REPLY_PENDING |
| AG-02 | agent-9391058a-1def-4677-b21d-4120cc3d40cb | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | PARTIAL_SENT_QUEUED_REPLY_PENDING | CREATED,SENT,ACKED,QUEUED,RESULT_WRITTEN | SKIP_ALREADY_SENT_REPLY_PENDING |
| AG-04 | agent-e6fbad16-922b-4efa-b4be-99aae729da6a | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | VERIFIED | RECEIVED,REPLIED,VERIFIED | SKIP_NEVER_REPEAT |
| AG-05 | agent-73949c74-6b9c-4ff1-9ffb-573d6fe0b800 | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | PARTIAL_SENT_QUEUED_REPLY_PENDING | CREATED,SENT,ACKED,QUEUED,RESULT_WRITTEN | SKIP_ALREADY_SENT_REPLY_PENDING |
| AG-06 | agent-397103c7-9a6e-480e-aaeb-a6b9a3dffb5f | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | PARTIAL_SENT_QUEUED_REPLY_PENDING | CREATED,SENT,ACKED,QUEUED,RESULT_WRITTEN | SKIP_ALREADY_SENT_REPLY_PENDING |
| AG-08 | agent-ddc7b0dc-404d-4dcb-8047-acf713bc4197 | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | PARTIAL_SENT_QUEUED_REPLY_PENDING | CREATED,SENT,ACKED,QUEUED,RESULT_WRITTEN | SKIP_ALREADY_SENT_REPLY_PENDING |
| AG-09 | agent-7ed10491-1c88-4c9b-a6a4-16656e52ff80 | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | PARTIAL_SENT_QUEUED_REPLY_PENDING | CREATED,SENT,ACKED,QUEUED,RESULT_WRITTEN | SKIP_ALREADY_SENT_REPLY_PENDING |
| AG-17 | agent-ebe72e02-d02a-42ac-b3c9-96407ab58726 | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | PARTIAL_SENT_QUEUED_REPLY_PENDING | CREATED,SENT,ACKED,QUEUED,RESULT_WRITTEN | SKIP_ALREADY_SENT_REPLY_PENDING |
| AG-21 | agent-86cc7020-dba8-4ef1-9dbc-63a094555756 | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | COORDINATOR_EVIDENCED | RESULT_WRITTEN | ELIGIBLE_AFTER_LIVE_READBACK |
| AG-ORCH | agent-421b6021-27cc-4b3d-a239-90a6e24c182a | ABSENT_FROM_LIST | NOT_VERIFIED / NOT_VERIFIED | PARTIAL_SENT_QUEUED_REPLY_PENDING | CREATED,SENT,ACKED,QUEUED,RESULT_WRITTEN | SKIP_ALREADY_SENT_REPLY_PENDING |

## Fluxo hook / watcher e gargalo

- Webhook: workflow presente=true, script presente=true, HTTP 202 historico evidenciado=false.
- Watcher: ativo evidenciado=true, intervalo 3 min evidenciado=true, ticks pulados observados=6.
- Gargalo: webhook ACK != execucao: quem processa e o polling gpt-spec-watch (AG-21, 3 min); runs longos fazem ticks seguintes serem skipped (missedPolicy=skip) e o hook fica atras do turno em andamento. Correcao operacional futura (fora deste escopo read-only): turnos curtos no chat-produtor e/ou intervalo menor aprovado pelo CEO.

## Revisao independente AG-17

- Status: REQUESTED_VIA_SPEC via agents/specs/revisao-independente-ag17-healthcheck-2026-12-16.json@a44b7614. Parecer nao presumido; AG-21 nao revisa a propria execucao.

## Limitacoes

- Sem openbot-cli neste ambiente: presenca ao vivo, Local Scripts (readback tecnico), provider/modelo e demais configuracoes ficam NOT_VERIFIED; confirmacao do CEO so consta como true/false com fonte estruturada validada (local_scripts_ceo_confirmation) e, sem ela, fica NOT_VERIFIED
- H3: este relatorio e um snapshot por readback dos results/*.json versionados no instante da geracao, sem rede nem novos pings; respostas nao versionadas nao aparecem e queued nao prova processamento, por isso o status segue PARTIAL ate respostas propria serem incorporadas como evidencia versionada
- Respostas PONG dos 8 alvos da Fase 2B seguem pendentes nos resultados; comunicacao deles e PARTIAL, nao PASS
- AG-21 nao se autoavalia: revisao independente do AG-17 foi solicitada via spec propria; parecer nao e presumido
- Nenhuma mensagem foi enviada por este prototipo; decisao de envio exige nova auditoria de dedupe com readback ao vivo

## STATUS

- FAIL

## EVIDENCIA

- Relatorio JSON: reports/openbot-healthcheck-2026-12-23.json
- Spec SHA: a44b761429f13934b56f26b51bd5addd26abb6a5
- Fontes: results/fase2b-validar-turnos-nativos-multiagente-roster-2026-12-16-80e0616f.json; results/openbot-ping-controlado-ag04-2026-12-15-2cfd7138.json; results/diagnostico-execucao-gpt-spec-watch-e-fase2b-2026-12-16-89450956.json

## FALHAS

- Status geral FAIL: ver matriz (respostas pendentes e/ou readback ao vivo indisponivel neste ambiente).

## ACAO IMEDIATA

- Executar o mesmo comando no PC com openbot-cli instalado para o readback ao vivo; aguardar respostas PONG da Fase 2B sem reenviar pings; cobrar parecer do AG-17 sobre este relatorio.

## RESPONSAVEL

- Operador local (Orca/OpenCode) executa e versiona; AG-17 revisa independentemente; CEO decide qualquer mudanca de configuracao.

## CRITERIO DE CONCLUSAO

- PASS exige CLI ao vivo com os dez IDs canonicos, resposta propria verificada por agente, fluxo diagnosticado e revisao AG-17 registrada. PARTIAL permanece ate isso.

## DEPENDENCIAS

- openbot-cli no ambiente de execucao; respostas assincronas dos agentes; parecer do AG-17 via spec de revisao.

## Recuperacao

- Se exit=2 (FAIL/BLOCKED): confirmar instalacao/login local da CLI e rodar novamente no ambiente correto. Se exit=1 (PARTIAL): nao reenviar pings; consultar STATUS/results e o parecer AG-17.

