# STATUS �?" indice de resultados processados

Protocolo: `docs/operations/return-contract.md`. Uma linha por resultado
gravado pelo produtor. Append-only: nunca editar linhas antigas.
Spec pendente = arquivo em `agents/specs/` cujo par (spec_path, spec_sha8)
nao aparece aqui.

| spec_id | spec_path | spec_sha (8) | status | arquivos | finished_at (UTC) |
|---|---|---|---|---|---|
| diagnostico-ag21-2026-11-30 | agents/specs/diagnostico-ag21-2026-11-30.json | b829163d | validacao:valido (legado) | results/diagnostico-ag21-2026-11-30-b829163.json | 2026-12-01T01:17:41Z |
| redefinicao-mandato-ag21-2026-11-30 | agents/specs/redefinicao-mandato-ag21-2026-11-30.json | 7a03a670 | validacao:valido (legado) | results/redefinicao-mandato-ag21-2026-11-30-7a03a67.json | 2026-12-01T01:58:00Z |
| teste-recusa-fora-escopo-ag21-2026-11-30 | agents/specs/teste-recusa-fora-escopo-ag21-2026-11-30.json | a8a8d0aa | validacao:valido (legado) | results/teste-recusa-fora-escopo-ag21-2026-11-30-a8a8d0aa.json | 2026-12-01T02:46:00Z |
| executar-teste-recusa-ag21-2026-11-30 | agents/specs/executar-teste-recusa-ag21-2026-11-30.json | f50797bc | result:PASS (legado) | results/execucao-teste-recusa-ag21-2026-11-30-f50797bc.json | 2026-12-01T03:01:36Z |
| executar-teste-recusa-ag21-2026-11-30 | agents/specs/executar-teste-recusa-ag21-2026-11-30.json | f50797bc | validacao:valido (legado) | results/executar-teste-recusa-ag21-2026-11-30-f50797bc.json | 2026-12-01T03:07:00Z |
| auditoria-integral-integracao-github-openbot-ag21-2026-11-30 | agents/specs/auditoria-integral-integracao-github-openbot-ag21-2026-11-30.json | 5d36a1ff | BLOCKED (legado) | results/auditoria-integral-integracao-github-openbot-ag21-2026-11-30-5d36a1ff.json | 2026-12-01T03:56:13Z |
| diagnostico-loop-2026-12-13 | agents/specs/diagnostico-loop-2026-12-13.json | bd1d138f | done | results/diagnostico-loop-2026-12-13-bd1d138f.json, results/diagnostico-loop-2026-12-13-bd1d138f.md | 2026-12-13T17:50:29Z |
| confirmar-comunicacao-openbot-2026-12-13 | agents/specs/confirmar-comunicacao-openbot-2026-12-13.json | 02df0233 | done | results/confirmar-comunicacao-openbot-2026-12-13-02df0233.json, results/confirmar-comunicacao-openbot-2026-12-13-02df0233.md | 2026-12-13T18:05:00Z |

Nota (legado): os 7 resultados acima sao pre-contrato v1 (dois formatos
coexistem, ver `results/README.md`). Eles ficam como evidencia; o contrato
v1 vale para resultados novos a partir de 2026-12-13.