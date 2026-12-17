# Resultado - corrigir-allowlist-spec-legada-runtime-readback-2026-12-16 (67c4c737)

## Resultado
done - allowlist exigida ja aplicada e revalidada neste run, sem nova
mudanca de guard. A correcao esta no commit `a46bc91`
(`fix(bridge): allowlist legacy runtime-readback spec gaps in guard`),
publicado pela spec anterior
`corrigir-ci-spec-legada-healthcheck-2026-12-16@f84186d6`, que registrou
esta spec como pendente de adjudicacao no run seguinte.

## Resumo
O objeto `legacySpecGaps` foi movido de `scripts/verify.mjs` para
`scripts/spec-guard.mjs` na correcao `a46bc91`, e o `verify.mjs` o consome
via `hasLegacyGap`. Nesse modulo, linha 34, a entrada e exatamente a pedida
nesta spec:

`"aio-openbot-healthcheck-runtime-readback-2026-12-16.json": ["status", "version", "purpose"]`

A spec legada nao foi editada: sha256
`1ab6cd0ee814a109da4dd506d9d9c23868284e1b555c5c4741224bd2cbfbba2d`
identico ao do diagnostico e do result `f84186d6` (spec sha
`acc0be73` inalterado). Edita-la mudaria seu sha e re-enfileiraria a tarefa
ja executada.

## Evidencias
- `scripts/spec-guard.mjs:34`: entrada exata `[status, version, purpose]`,
  sem outros gaps; consumida por `scripts/verify.mjs` (import de
  `specFieldOk`/`hasLegacyGap`)
- `test/spec-guard.test.mjs`: ativa valida sem missing; ativa invalida
  continua falhando em status/version/purpose/created_at omitidos; legada
  allowlisted exatamente nos 3 gaps (deepEqual, sem id/created_at/
  execution_target); outro filename nao herda o allowlist
- `npm test`: 59 pass / 0 fail
- `node scripts/verify.mjs`: ALL OK - legada vira WARN allowlisted nos 3
  campos, nenhum FAIL
- GitHub Actions `Test OpenBot bridge` run `49714026460` no head `a46bc91`
  (commit de correcao): **success**
  (https://github.com/wfjajara/gpt-openbot-bridge/actions/runs/49714026460)
- Claim: `results/claims/corrigir-allowlist-spec-legada-runtime-readback-2026-12-16-67c4c737.json`
  (producer `orca-opencode`, claimed 2026-12-16T04:03:14Z, commit `76b04b6`)

## Pendencias
- Nenhuma pagina do Notion nomeada na spec; nada foi anexado.
- Este run nao introduziu commit de codigo: a tarefa ja estava satisfeita
  por `a46bc91`, apenas adjudicada aqui com revalidacao completa.
