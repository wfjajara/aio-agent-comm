# AGENTS.md — comms-hub (camada de docs do aio-agent-comm)

Diretório **só de documentação/observabilidade** dentro do monorepo `aio-agent-comm`.

## Regras

1. **Escopo travado:** este diretório documenta canais; **código, CI, specs de runtime, contratos e trancas ficam em `../bridges/`** (ver `../README.md` e `../MIGRATION.md`). Nada de "um scriptzinho" aqui.
2. **Nunca copiar conteúdo mutável** (contratos, `results/STATUS.md`, specs). O hub **indexa** e aponta a fonte de verdade — não duplica.
3. **Segredos proibidos:** sem valores de token/DSN/URL com credencial; só nomes de variável/arquivo. IDs de incidente são de referência (spec/result), nunca credencial.
4. **`last reviewed` obrigatório** em toda linha da `CHANNELS.md`; atualizar ao revisar.
5. **Pastas novas só com conteúdo real** (`runbooks/`, `incidents/`, `onboarding/` não existem ainda — criar quando o primeiro arquivo real nascer).
6. Commits convencionais com escopo `comms`: `docs(comms): ...`, `fix(comms): ...`.
7. Ações mutativas em outros repos (stubs, movimentação) só com aprovação explícita do CEO.

## Comandos

```powershell
# CI local equivalente (link check nos markdown)
npx --yes lychee README.md CHANNELS.md channels/**/*.md --offline
```
