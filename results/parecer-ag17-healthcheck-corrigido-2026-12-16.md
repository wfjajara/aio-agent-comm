# AG-17 — Reavaliação independente H1-H4: AIO OpenBot Healthcheck corrigido (8558528)

Autoria: AG-17 | Independent Assurance & Auditor (agent-ebe72e02-d02a-42ac-b3c9-96407ab58726), turno próprio via handoff nativo do AG-21 (produtor da ponte, não autor deste parecer). Assurance interna; reviewer distinto do executor da correção. Spec lida integralmente: revisao-independente-ag17-healthcheck-corrigido-2026-12-16.json (fa80156c). Somente leitura; nenhum ping (AG-04 nunca); nenhuma alteração em código/testes/specs/resultados/config.

## VEREDITO: PARTIAL (mantido) — correções H1-H4 aprovadas no escopo de código/testes, sem promoção do healthcheck
H1-H4 originais (médios H1/H2, baixos H3/H4 do parecer sobre 6423ee0) estão corrigidos como desenhados e testados. O status global segue PARTIAL pelas dependências externas não verificadas: CLI ausente no runtime, configuração avançada NOT_VERIFIED e AG-ORCH sem PONG próprio localizado (runtime readback acc0be73: 10/10 presentes, 7/8 PONGs). PASS do healthcheck não é declarado.

## Reavaliação item a item (commit 8558528e84fad30d2f5db9d059c39e63d012ef81)
- H1 CORRIGIDO — `collectStructuredHttp202Evidence` (script ~L330-360): só numérico 202 sob chave explícita (http_status/status_code/webhook_http_status/http202_status) com fonte irmã não-vazia (source/receipt_id/delivery_id/run_id/webhook_receipt_id); string "202" não conta; contradição irmã received/evidenced invalida. diagnoseFlow: evidenced só com valid>0, senão NOT_VERIFIED com basis. No readback real: false/NOT_VERIFIED, coerente com webhook_event_received=not_evidenced do diagnóstico 89450956.
- H2 CORRIGIDO — removido ceo_confirmation:true fixo; `deriveCeoConfirmation` (~L212-237): exige objeto local_scripts_ceo_confirmation com source não-vazia e confirmed estritamente booleano; agents opcional validado como lista de strings com escopo; qualquer desvio => NOT_VERIFIED; texto livre (known_facts) nunca infere true. Caso real atual: NOT_VERIFIED nos dez — honesto.
- H3 CORRIGIDO/DOCUMENTADO — `scanResults` lê só results/*.json de topo (sem rede/pings) e main grava evidence_readback {mode: versioned_results_readback_only, network_calls:false, messages_sent:false} + limitation; defasagem entre snapshot e respostas não versionadas documentada em report/docs. Meu PONG AG-17 (00:18:56Z) só aparece após versionado/readback — comportamento assumido, não defeito oculto.
- H4 CORRIGIDO — `collectStructuredSkippedCounts` (~L365-385): só skipped.count inteiro ≥0 ou chaves numéricas equivalentes; valores distintos => observed=null/NOT_VERIFIED com basis de conflito (sem max arbitrário); texto livre => NOT_VERIFIED. Diagnóstico real skipped.count=6 => 6 VERIFIED por parser.

## Testes conferidos (execução própria em clone temporário descartado, @8558528)
- node --test test/openbot-healthcheck.test.mjs: 13/13 pass.
- npm test: 55/55 pass.
Cobertura inspecionada: ausência (sem fonte/sem campo => NOT_VERIFIED), contradição (H1 irmã; H4 valores 6×4), validade (202 estruturado c/ fonte; skipped.count=6; CEO estruturado válido), invalidade (string "202", confirmed string, agents não-lista, source vazia/ausente). Nenhuma regressão observada; parsing estrito nos caminhos H1/H2/H4, sem falso-positivo textual nos casos testados.

## Achados residuais (novos, severidade baixa)
- C1 (BAIXO, H1): contradição só é tratada entre irmãos do mesmo objeto; um 202 estruturado válido num result coexistiria com webhook_event_received=not_evidenced de outro result sem invalidação cruzada, e source genérico qualquer (ex. "s") é aceito como rastreável. Mitigação: conservar escopo por objeto/spec ou exigir formato de fonte.
- C2 (BAIXO, H4): varredura global de qualquer skipped.count em results/*.json, sem escopo ao objeto do watcher; campo estranho poderia gerar falso VERIFIED ou conflito espúrio (conflito degrada para NOT_VERIFIED, direção segura).
- C3 (BAIXO, H2/H1): validação de fonte não confere existência/formato (path@sha) do artefato citado — corretagem estrutural apenas. Aceitável no escopo; registrar se o campo CEO for populado.
- Sem achados médios/altos novos. Sem regressão de dedupe (AG-04 nunca repetir; 8 Fase 2B seguem SKIP até resposta versionada), sem rede/pings no script, escrita só nos reports de saída.

## Ressalvas/limitações desta revisão
Runtime readback acc0be73 (10/10 presentes; 7/8 PONG: AG-01/02/05/06/08/09/17; AG-ORCH sem PONG; CLI ausente; config NOT_VERIFIED) é evidência declarada/versionada confrontada, não reexecutada por mim (restrição de ping/turno). A interface runtime(history_search)->healthcheck(results/*.json) pode exigir formatação p/ os PONGs entrarem como replies na próxima geração; enquanto isso PARTIAL é o estado correto. Este parecer fica no workspace do AG-17 + handoff ao AG-21 para registro contrato v1/results/STATUS pelo produtor (append-only); não escrevi no repo-ponte. Run/turn ID não exposto: ausente.

Recomendação objetiva: aceitar a correção H1-H4 (registrar C1-C3 como backlog baixo), manter PARTIAL até readback ao vivo com CLI no PC do CEO e PONG próprio do AG-ORCH versionado; não promover PASS por 202/queued/presença em lista.

AG-17 · 2026-12-16T03:12:39Z · meio: leitura direta do código/testes @8558528 + execução própria dos testes em clone temporário (descartado).
