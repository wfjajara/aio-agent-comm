# agents/specs — convencao e limitacoes

JSONs que disparam entrega real: **todo arquivo `*.json` aqui incluido**
gera evento `agent.spec.updated` no OpenBot a cada push em `main` que o altere
(`.github/workflows/openbot-spec.yml` -> `scripts/notify-openbot.mjs`).
Nao coloque fixtures neste diretorio sem querer entrega — a fixture
`exemplo.json` vive em `test/fixtures/` desde a Fase 2 (2026-12-13).

## Convencao / contrato aditivo (Fase 2, gate `verify.mjs`)

- Nome: `<slug>-ag21-<AAAA-MM-DD>.json` (`id` pode divergir do nome em specs legadas).
- Obrigatorio em toda spec: `status` (string nao vazia).
- Obrigatorio em specs novas: `id`, `version` (string|number), `purpose` e
  timestamp (`created_at` ou `createdAt`). Gaps legados allowlisted no
  `verify.mjs` viram WARN, nao FAIL (`diagnostico-ag21-2026-11-30.json`,
  `teste-recusa-fora-escopo-ag21-2026-11-30.json`).
- `execution_target` (ADR-0001, obrigatorio em specs novas desde 2026-12-15):
  `ORCA_LOCAL` (roteamento local padrao) ou `OPENBOT_DIRECT` (somente o
  OpenBot executa; o dispatcher local nunca clama). Specs legadas sem o
  campo equivalem a `ORCA_LOCAL` (WARN allowlisted no gate).
- Propriedades adicionais sao permitidas (schema aditivo); sem enum de
  `status` nem formato de data impostos (drift legado conhecido).

## Limites honestos

- Sem credenciais/API keys em spec: o payload vai ao provider do modelo.
- Deletar uma spec **nao** gera evento (`--diff-filter=AMR` exclui `D`) —
  decisoes da Fase 2 em `docs/architecture/ARCHITECTURE.md` (delecao tratada
  pelo polling; `deliveryId` segue run-scoped para o replay manual).
