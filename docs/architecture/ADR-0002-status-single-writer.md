# ADR-0002 — STATUS.md tem um unico escritor: append-status.mjs

Status: Aceito — 2026-12-15

## Contexto

`results/STATUS.md` e append-only, mas tres appends manuais em formatos
diferentes (pipe-table, virgula, UTF-16LE) quebraram leitores estritos e
fizeram o watcher reportar pendencias falsas.

## Decisao

Todo produtor grava a linha do STATUS somente via
`node scripts/append-status.mjs --spec-path ... --status ... --files ...`.
O helper garante: linha pipe-table no formato exato do cabecalho, UTF-8,
sha8 derivado do git (`origin/main`), rejeicao de par duplicado (exit 3)
e de padroes obvios de segredo nos argumentos (exit 4). Append manual e
proibido (contrato de retorno, docs/operations/return-contract.md).

Os leitores (watcher, ops-status, dispatcher) mantem parsing tolerante
apenas como defesa contra o historico ja gravado; linhas antigas nunca
sao editadas.

## Consequencias

- O indice volta a ser confiavel para todos os consumidores.
- Produtores externos (OpenBot) precisam rodar o helper no clone local;
  a instrucao pronta no apendice do contrato ja foi atualizada.
