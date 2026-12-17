# AG-17 — Parecer de revisão independente: protótipo AIO OpenBot Healthcheck

Autoria explícita: AG-17 | Independent Assurance & Auditor, agent-ebe72e02-d02a-42ac-b3c9-96407ab58726. Classificação: assurance interna (reviewer distinto do produtor AG-21; sem autodeclaração de independência além da segregação demonstrada neste turno). Spec: revisao-independente-ag17-healthcheck-2026-12-16.json@ c8aecda7 (AG-21 reivindicou só como produtor da ponte; não assinou por mim nem se autoavaliou — confirmado no texto). Nenhum ping novo; nenhuma alteração de config/permissão/credencial/hook/rotina/agente nesta revisão.

## Veredito: PARTIAL (com ressalvas; sem achado bloqueante)
Concordante com o overall do relatório. O protótipo é somente-leitura por desenho e a deduplicação está correta no escopo testado; PARTIAL permanece porque presença ao vivo/Local Scripts técnico/configuração seguem NOT_VERIFIED sem CLI e 8 comunicações seguem aguardando incorporação de resposta própria via readback.

## Evidências conferidas por leitura direta (repo wfjajara/gpt-openbot-bridge @ 6423ee024d9caa5868d3297b9b3740ef13385c4a)
- Commit 6423ee0 (2026-12-16T01:05:26Z, pai dc450bbe = commit_sha gravado no relatório, gerado 01:05:14.220Z): adiciona script 567l, teste 204l, docs, reports/*.json (754l)/.md, modifica package.json/verify.mjs.
- Relatório: overall PARTIAL exit 1, sending=disabled_read_only_prototype, CLI indisponível, 1/10 VERIFIED (AG-04), 8 PARTIAL_SENT_QUEUED_REPLY_PENDING, 1 COORDINATOR_EVIDENCED (AG-21).
- Fase 2B (80e0616f): 8 pings queued após list_agents ready 00:18:00Z, message/delivery IDs por alvo confrontados; AG-04 fora. Ping AG-17 da Fase 2B = 056be107-1484-4a3f-9c20-80a18ec47b42.
- AG-04 (2cfd7138): PONG próprio 2026-12-15T14:58:54Z, send f7e35810, reply 808b82f3 — sustenta VERIFIED/SKIP_NEVER_REPEAT.
- Diagnóstico (89450956): readback rotina gpt-spec-watch active=true, 3 min, missedPolicy=skip, 6 ticks skipped 00:04-00:19Z, webhook recebido = not_evidenced; gargalo = serialização/run longo.
- Script (grep+leitura): sem send_message/fetch/rede; spawnSync shell:false só p/ git log/rev-parse e probe CLI; escritas só nos reports JSON/MD de saída. Testes cobrem parsePong estrito, dedupe NOTHING_REsent/AG-04 never-repeat, queued=PARTIAL vs PONG=VERIFIED, overall/exit codes.

## Achados por severidade
- MÉDIO H1 — `historic_http202_evidenced` por regex /HTTP 202/ sobre todo o texto das evidências: o diagnóstico diz webhook recebido=not_evidenced, mas menções à frase geram true no relatório. O texto do gargalo está correto (ACK≠execução), porém o booleano superestima a evidência histórica de um 202 real.
- MÉDIO H2 — `local_scripts.ceo_confirmation=true` fixo no código para todo o roster, com basis citando known_facts da spec, mas sem leitura/validação dessa fonte em runtime: separação CEO-vs-técnico está correta e technical_readback=NOT_VERIFIED, porém o true é asserção embutida, não evidência re-derivada.
- BAIXO H3 — snapshot defasado por desenho: relatório lê results/ versionados, não respostas ao vivo; meu PONG ao ping Fase 2B AG-17 foi enviado neste histórico em 2026-12-16T00:18:56Z (queued), mas o relatório de 01:05:14Z mantém AG-17 PARTIAL. Correto como PARTIAL até readback registrar a resposta; queued não prova processamento pelo AG-21.
- BAIXO H4 — contagem de ticks pulados por 5 regexes sobre o mesmo texto (usa max, hoje 6 conferindo com o diagnóstico): frágil a dupla contagem futura; sem impacto no relatório atual.
- Sem achado: deduplicação (AG-04 SKIP_NEVER_REPEAT; 8× SKIP_ALREADY_SENT_REPLY_PENDING; AG-21 BLOCKED_NO_RUNTIME_ACCESS; fresh+CLI só ELIGIBLE_AFTER_LIVE_READBACK), separação presença/Local Scripts/config/estágios, queued≠execução, limitações honestas, parecer AG-17 não presumido no relatório (NOT_REQUESTED→REQUESTED_VIA_SPEC), garantias read-only.

## Ressalvas e pendências
1. Rodar no PC com openbot-cli p/ readback ao vivo (presença, Local Scripts técnico, config) — sem isso PASS é inatingível por desenho.
2. Incorporar respostas próprias pós-Fase 2B via evidência versionada/readback, sem reenviar pings (minha resposta AG-17 de 00:18:56Z consta neste turno, queued).
3. Corrigir H1 (evidenciar 202 por campo estruturado, não regex de menção) e H2 (derivar ceo_confirmation da spec/fonte, com default NOT_VERIFIED).
4. Este parecer fica no meu workspace + handoff nativo ao AG-21; não escrevi no repo-ponte nem assinei contrato v1 em results/ por este turno — fechamento/push cabe ao fluxo do produtor. Run/turn ID não exposto neste turno: ausente.

AG-17 · 2026-12-16T01:08:37Z (medição) · limitações: sem execução local do protótipo/testes neste ambiente e sem CLI ao vivo; revisão estática + confronto documental das evidências brutas citadas.
