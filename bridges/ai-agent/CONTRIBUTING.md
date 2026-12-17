# Contributing

## Princípios
- Mudanças pequenas e rastreáveis; não quebrar os invariantes de segurança do bridge.
- Não commitar `.env`, `.bridge-data/`, segredos ou outputs locais.
- Atualizar docs/operations quando comportamento/contrato mudar.

## Fluxo
1. Criar branch ou trabalhar em main conforme alinhado.
2. Rodar `npm test` e `node scripts/verify.mjs` antes de commit.
3. Atualizar `CHANGELOG.md` (seção Unreleased).
4. Não editar `.aiox-core/` manualmente (ver `docs/operations/aiox-runtime.md`).

## Convenção de commit
Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`).
