# Resultado - corrigir-ci-spec-legada-healthcheck-2026-12-16 (f84186d6)

## Resultado
done - correção mínima de CI aplicada e publicada no commit `a46bc91`
(`fix(bridge): allowlist legacy runtime-readback spec gaps in guard`).

## Resumo
Causa raiz (diagnóstico `4ae2ad07`): `scripts/verify.mjs` revalida todas as
specs a cada run disparado e a histórica
`aio-openbot-healthcheck-runtime-readback-2026-12-16.json` (já executada,
`acc0be73`) não tinha `status`/`version`/`purpose` nem entrada no allowlist.
Correção: novo módulo `scripts/spec-guard.mjs` com o `legacySpecGaps`
movido do verify + entrada exata
`"aio-openbot-healthcheck-runtime-readback-2026-12-16.json": ["status", "version", "purpose"]`;
o `verify.mjs` importa `specFieldOk`/`hasLegacyGap` dele, sem mudar lógica
nem mensagens. A spec legada não foi editada (sha256
`1ab6cd0e...` idêntico ao do diagnóstico): editá-la mudaria seu sha e
re-enfileiraria a tarefa já concluída.

## Evidencias
- Arquivos: `scripts/spec-guard.mjs` (novo), `scripts/verify.mjs`,
  `test/spec-guard.test.mjs` (novo: ativa válida, ativa inválida, legada
  histórica exatamente nos 3 gaps, não-herança por outro filename)
- `npm test`: 59 pass / 0 fail (55 + 4 novos)
- `node scripts/verify.mjs`: ALL OK — legada vira WARN allowlisted nos 3 campos
- GitHub Actions `Test OpenBot bridge` run `49714026460` no head `a46bc91`: **success**
  (https://github.com/wfjajara/gpt-openbot-bridge/actions/runs/49714026460)
- Claim: `results/claims/corrigir-ci-spec-legada-healthcheck-2026-12-16-f84186d6.json`
  (producer `orca-opencode`, claimed 2026-12-16T03:54:07Z, commit `49f4033`)
- Specs novas não afrouxadas: fora a entrada exata, todos os campos obrigatórios seguem exigidos

## Pendencias
- A spec seguinte `corrigir-allowlist-spec-legada-runtime-readback-2026-12-16@67c4c737`
  pede a mesma allowlist exata já aplicada aqui; permanece pendente para
  adjudicação no próximo run (1 spec por run), sem nova mudança de guard.
- Nenhuma página do Notion nomeada na spec; nada foi anexado.
