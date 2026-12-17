# Onboarding — como o GPT cria specs (pós-monorepo aio-agent-comm)

> Guia canônico para colar nas instruções do ChatGPT/GPTs que emitem specs.
> Atualizado na migração para o monorepo (2026-12-17). Fonte de verdade dos
> contratos: `../../bridges/gpt-openbot/agents/specs/README.md` e
> `../../bridges/gpt-openbot/docs/operations/return-contract.md`.

## Repositório e caminhos

- **Repo único:** `wfjajara/aio-agent-comm` (NÃO usar mais `gpt-openbot-bridge`,
  `ai-agent-bridge` ou `aio-comms-hub` — serão arquivados).
- **Specs de qualquer canal:** `bridges/gpt-openbot/agents/specs/<slug>-<AAAA-MM-DD>.json`
  - Canal 1 (GPT → OpenBot): `"execution_target": "OPENBOT_DIRECT"`
  - Canal 2 (GPT → Orca): `"execution_target": "ORCA_LOCAL"` (ou `"destination": "ORCA_LOCAL"`)
- Resultados caem em `bridges/gpt-openbot/results/` (Canal 1) e
  `bridges/ai-agent/results/` (Canal 2), sempre via contrato `result@1`.

## Campos obrigatórios (specs novas, gate de CI)

```json
{
  "id": "<slug>-<AAAA-MM-DD>",
  "version": 1,
  "created_at": "<ISO-8601>",
  "status": "requested",
  "purpose": "<o que a spec pede>",
  "execution_target": "OPENBOT_DIRECT | ORCA_LOCAL",
  "approved_by_ceo": true,
  "request": { "title": "...", "questions": ["..."], "restriction": "..." }
}
```

- `approved_by_ceo: true` é obrigatório para ações mutantes; specs read-only de
  diagnóstico podem omitir, mas o campo evita `rejected_needs_approval`.
- `exemplo.json` é fixture — nunca commitar fixtures em `agents/specs/`.
- Nunca incluir segredos, tokens ou conteúdo de `.env` na spec.
- Deletar spec não gera evento; mudança de conteúdo gera novo `spec_sha` e pode
  re-executar — trate specs como imutáveis após adjudicadas.

## Fluxo

1. GPT commita a spec em `main` do `aio-agent-comm` → workflow
   `openbot-spec.yml` entrega ao OpenBot (HTTP 202).
2. AG-21 (`gpt-spec-watch`) faz polling do clone local e executa specs
   `OPENBOT_DIRECT`; specs `ORCA_LOCAL` são puladas pelo Canal 1 e executadas
   pelo executor Orca (Canal 2).
3. Resultado volta como `results/<spec>-<sha8>.json|.md` + linha append-only em
   `results/STATUS.md`.
