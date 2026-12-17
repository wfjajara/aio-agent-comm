# ADR-0001 — Claim ledger no git: um unico produtor por spec

Status: Aceito — 2026-12-15

## Contexto

Dois produtores (OpenBot `gpt-spec-watch` e sessoes locais) executaram a
mesma spec em duplicidade. O transporte (git) funcionava; a coordenacao
nao existia: quem "pegava" a spec era decidido por heuristica de tempo
(janela de 30 min do dispatcher local).

## Decisao

1. Antes de executar um par (spec_path, spec_sha8) pendente, o produtor
   commita `results/claims/<basename>-<sha8>.json` (via
   `scripts/claim-spec.mjs`) e faz push em `origin/main`. O push e o lock
   distribuido: push rejeitado ou claim ja presente no origin = outro
   produtor venceu; o perdedor sai sem executar (exit 4).
2. Ao terminar, o produtor atualiza o claim para `done`/`abandoned`
   (mesmo arquivo, novo commit).
3. Specs NOVAS (criadas a partir de 2026-12-15) devem declarar
   `execution_target` (`ORCA_LOCAL` | `OPENBOT_DIRECT`). O gate
   (`scripts/verify.mjs`) falha spec nova sem o campo. Specs legadas sem
   o campo equivalem a `ORCA_LOCAL` (WARN allowlisted; edita-las mudaria
   o sha e reenfileiraria a execucao). Specs mutantes novas tambem
   declaram `approved_by_ceo: true`; sem isso o produtor grava
   `rejected_needs_approval` e nao executa (return-contract).
4. `OPENBOT_DIRECT` nunca e reivindicada pelo dispatcher local.

## Consequencias

- Duplicidade vira impossivel por construcao, nao por heuristica.
- A janela de 30 min do dispatcher local permanece apenas como cortesia
  para o produtor primario (que ainda nao consulta o ledger).
- Custo: 2 commits extras por spec executada (claim + update).
