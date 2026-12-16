# Resultado — corrigir-h1-h4-healthcheck-ag17-2026-12-16

## Resultado

done — correções H1-H4 do parecer AG-17 implementadas, testadas e versionadas no commit `8558528e84fad30d2f5db9d059c39e63d012ef81` (claim `011e61d` em `results/claims/corrigir-h1-h4-healthcheck-ag17-2026-12-16-de839024.json`). Status global do healthcheck segue **PARTIAL** (exit 1), sem promoção a PASS.

## Resumo

- **H1 (MÉDIO):** `historic_http202_evidenced` não usa mais regex de menção. Só conta registro estruturado: `202` numérico sob chave de status explícita com fonte rastreável no mesmo objeto e sem contradição irmã. No readback real virou `false`/`NOT_VERIFIED` (o diagnóstico `89450956` registra `webhook_event_received=not_evidenced`).
- **H2 (MÉDIO):** removido o `ceo_confirmation: true` fixo. Derivação apenas de campo estruturado validado `local_scripts_ceo_confirmation {confirmed, source, agents?}`; sem ele (caso atual — só há a frase em `known_facts`), `NOT_VERIFIED` nos dez agentes, sem inferência.
- **H3 (BAIXO):** verificado que a regeneração lê somente `results/*.json` versionados (sem rede/pings, campo `evidence_readback`); resposta não versionada não aparece e queued não prova processamento. Limitação documentada em código, relatório e docs.
- **H4 (BAIXO):** ticks pulados só de campo numérico estruturado (`skipped.count` ou equivalente); texto livre ou valores conflitantes ⇒ `NOT_VERIFIED`. No diagnóstico real, `evidence.routine_readback.lastRun.skipped.count = 6` ⇒ `VERIFIED` por parser, não regex.
- Zero pings enviados; nenhuma configuração/runtime alterada; escritas apenas no repo da ponte.

## Evidencias

- `npm test`: 55/55 pass; healthcheck isolado: 13/13 (novas regressões H1-H4 cobrindo ausente, contraditório, válido e inválido); `node scripts/verify.mjs`: ALL OK antes do par.
- Readback real (`--out-dir` temporário, sem sobrescrever `reports/` anteriores): PARTIAL exit 1, CLI ausente neste ambiente, verified=1, partial=8, coordinator=1; 52 arquivos escaneados, 0 erros de parse.
- Arquivos: `scripts/openbot-healthcheck.mjs`, `test/openbot-healthcheck.test.mjs`, `docs/operations/openbot-healthcheck.md` (commit `8558528`).

## Pendencias

- **Parecer AG-17 sobre a versão corrigida: bloqueio documentado.** Esta spec proíbe novos pings; sem ping não há como contatar o AG-17 neste run, e parecer não foi presumido nem autoassinado. Ação imediata: produtor versionar nova spec de revisão sobre `8558528` (padrão v2 `78ff83d`) para turno próprio do AG-17.
- Readback ao vivo no PC do CEO com `openbot-cli` (presença, Local Scripts técnico, configuração) e respostas próprias dos 8 agentes da Fase 2B como evidência versionada — dependências externas mantêm o PARTIAL.
- Opcional: declarar o campo estruturado de confirmação do CEO na spec-fonte para `ceo_confirmation` sair do `NOT_VERIFIED` sem inferência.
