# Contribuindo

- Branches curtas a partir da branch padrão (`feat/<slug>` ou `fix/<slug>`); PRs pequenos e com prazo.
- Nunca commite segredos, tokens ou arquivos `.env`.
- Rode o gate local antes de abrir o PR: `npm run verify` (estrutura + parse das specs + testes; não há lint configurado). Node oficial: 24 (`.nvmrc`).
- Merge somente com checks verdes (o GitHub Actions voltou a executar em 2026-12-13; em qualquer falha/pendência de CI, revisão manual explícita do mantenedor + `npm run verify` verde local).
