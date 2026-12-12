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

Sem schema de result ate a Fase 2 (`docs/architecture/ARCHITECTURE.md`).
Correlacao spec→result e por nome de arquivo + sha, nao por `deliveryId`
(esse so aparece no log do job do Actions).
