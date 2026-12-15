# ADR-0005 — Modelo free padronizado em tudo: openrouter/openrouter/free

Status: Aceito — 2026-12-15

## Contexto

Automacoes/sessoes misturavam modelos: o pool `opencode/*-free` estourou a
quota repetidamente (`Free usage limit reached` no log), enquanto
`openrouter/openrouter/free` respondia normal. Sem default global,
cada sessao nova herdava comportamento imprevisivel.

## Decisao

1. O modelo padrao global e exatamente `openrouter/openrouter/free`
   (`~/.config/opencode/opencode.json` → `"model"`), valendo para
   terminal, service e novas sessoes sem flag.
2. Automações de prompt fixam o mesmo modelo no subagent (manutencao
   diaria). Automações shell nao usam LLM (nada a padronizar).
3. O dispatcher local (`scripts/dispatch-claim.mjs`) usa o modelo como
   constante exata: qualquer `BRIDGE_DISPATCH_MODEL` divergente e
   recusado com exit 2. Nenhum modelo pago, nenhum `opencode/*-free`.

## Consequencias

- Uma unica quota free para gerenciar; falhas por quota sao visiveis
  no painel (ADR-0004).
- Sessoes ja abertas mantem o modelo da criacao; o default novo vale
  para o que nasce depois (service reiniciado em 2026-12-15).
