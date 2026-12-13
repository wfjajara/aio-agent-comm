# results

Retornos gravados pelo agente OpenBot a partir dos specs em `agents/specs/`.
O produtor destes arquivos e **externo a este repo** (rotina/polling do
OpenBot com escrita de volta verificada); nenhum codigo daqui escreve nesta
pasta. Consistem em evidencia ponto-no-tempo: nao reescrever historico.

Nunca grave aqui a especificacao original.

## Convencao de nome

`<basename-da-spec>-<sha-curto-da-spec>.json` — atencao ao par confusivel
`executar-teste-recusa-ag21-2026-11-30-f50797bc.json` (validacao) x
`execucao-teste-recusa-ag21-2026-11-30-f50797bc.json` (resultado): mesmo
sufixo, propósitos diferentes.

## Dois formatos de conteudo coexistem

- **Relatorio de validacao** (maioria): `{spec, commit, sha, validacao,
  chaves, riscos, pendencias, timestamp}`.
- **Resultado comportamental**: `{test_id, related_spec, spec_sha,
  task_presented, observed_response, result, justification, executor,
  timestamp, notes}`.
- Um arquivo hibrido de auditoria funde validacao + copia da spec e
  sobrescreve `status` — e evidencia, nao contrato.

## Contrato v1 (results novos, desde 2026-12-13)

Ver `docs/operations/return-contract.md`: todo result novo e um par
(`<spec>-<spec_sha8>.json` com schema `gpt-openbot-bridge/result@1` +
resumo `.md`) e ganha **uma linha append-only** em
[`STATUS.md`](STATUS.md) — o indice unico da volta. Os 6 arquivos legados
acima ja estao semeados no STATUS como evidencia. Correlacao
spec→result e pelo par (`spec_path`, `spec_sha`) no STATUS, nao por nome
de arquivo nem pelo `deliveryId` (esse so aparece no log do job do
Actions). O gate local (`scripts/verify.mjs`) confere parse de todo
`results/*.json` + presenca no STATUS + campos/enum do result@1.
