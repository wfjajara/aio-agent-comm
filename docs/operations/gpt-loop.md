# Loop GPT (web) — protocolo de leitura/escrita

Como o ChatGPT gratuito participa do loop sem API paga: o GitHub e a caixa
de correio dos dois lados. O GPT escreve specs; o OpenBot devolve results;
o GPT le results. Nenhum conteudo e copiado manualmente entre ferramentas.

## URLs fixas (repo publico, leitura bruta sem login)

- Indice da volta: https://raw.githubusercontent.com/wfjajara/gpt-openbot-bridge/main/results/STATUS.md
- Resumo de um resultado: https://raw.githubusercontent.com/wfjajara/gpt-openbot-bridge/main/results/<basename-da-spec>-<spec_sha8>.md
- JSON do resultado: mesma base com `.json`
- Contrato: https://raw.githubusercontent.com/wfjajara/gpt-openbot-bridge/main/docs/operations/return-contract.md

## Fluxo por rodada

1. GPT abre o STATUS e identifica a ultima linha (spec_id + status).
2. GPT le o `.md` dessa linha (e o `.json` se precisar de evidencia crua).
3. GPT resume para o CEO e propoe a proxima spec (ou declara fim da rodada).
4. Nova spec = arquivo novo em `agents/specs/` via connector do GitHub,
   com push em `main`. O webhook ack valida em segundos; o produtor
   (polling ~3 min + execucao) grava o retorno e commita.
5. CEO so precisa dizer ao GPT: "le o STATUS e continua".

## Campos obrigatorios de uma spec nova

```json
{
  "id": "slug-unico-AAAA-MM-DD",
  "version": 1,
  "created_at": "2026-12-13T00:00:00Z",
  "status": "requested",
  "purpose": "uma frase",
  "request": {
    "title": "titulo curto",
    "task": "o que fazer, ou questions: [...]",
    "restriction": "read-only: nao criar/alterar agentes, arquivos, configuracoes, permissoes ou workflows; retornar apenas relatorio"
  }
}
```

- Padrao e read-only. Acao mutante exige `"approved_by_ceo": true` no JSON
  (decisao do CEO registrada); sem isso o produtor recusa com
  `rejected_needs_approval` (ver contrato).
- Nunca incluir credenciais, tokens ou chaves em spec (vai ao provider do
  modelo no OpenBot e fica em repo publico).

## Prompt-modelo para colar no GPT (uma vez por conversa)

```text
Voce participa de um loop GPT -> GitHub -> OpenBot. Repo: wfjajara/gpt-openbot-bridge (publico).
1) Leia https://raw.githubusercontent.com/wfjajara/gpt-openbot-bridge/main/results/STATUS.md
2) Leia o resumo .md da ultima linha e o .json se precisar de evidencia.
3) Me resuma o resultado em portugues simples e proponha a proxima spec seguindo docs/operations/gpt-loop.md
   (campos id, version, created_at, status, purpose, request{title, task, restriction}; padrao read-only;
   mutante so com approved_by_ceo=true).
4) Ao gerar a spec, crie o arquivo em agents/specs/ e faca commit/push em main. Depois me avise:
   "spec enviada, o retorno aparece no STATUS em alguns minutos".
Nao invente resultados: se o STATUS nao tiver a spec atual, diga que ainda esta pendente.
```

## Limites honestos

- GPT gratuito nao dispara webhooks nem roda em background: quem escreve a
  spec e o GPT via connector na conversa aberta; a leitura do retorno
  acontece na proxima mensagem/conversa do CEO.
- Se o connector de escrita do GPT nao estiver disponivel, o fallback e o
  Orca-comandante (`docs/operations/orca-commander.md`) commitar a spec —
  o caminho da volta e o mesmo.
