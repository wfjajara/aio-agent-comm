# Backlog operacional - gpt-openbot-bridge

Documento vivo de pendencias (padrao P1 do `aio-setup-playbook/aiox/repo-structure-standard.md`).
Criado pelo ciclo diario `repo-maintainer` em 2026-12-12 (correcao documental segura, sem mudanca de produto).

## Daily inspection 2026-12-12 (repo-maintainer)

- Inspected: branch `main` sync 0/0, working tree clean, sem stash/conflitos, `.env` nao rastreado, ultimo commit `d808496`. Workflows proprios presentes (`openbot-spec.yml`, `test-openbot-bridge.yml`) e pasta `test/` existente.
- **MEDIA - estrutura P0/P1 ausente**: sem `docs/README.md`, `docs/operations/*` (alem deste arquivo), `CHANGELOG.md`, `LICENSE`, `.editorconfig`, `.nvmrc`, `scripts/verify.*` (gate local unico). Estruturacao em onda propria, com aprovacao do CEO; nao duplicar os workflows existentes.
- **ALTA (externa, herdada)**: alertas Dependabot em snapshot vendorizado `.aiox-core/health-dashboard` (64 no default branch segundo o GitHub no push deste ciclo) — tratar via upgrade do snapshot/bind validado, nao por edicao manual sem teste.
- **BAIXA**: branches remotas `feat/event-driven-*`/`fix/event-driven-*` ja mergeadas em `main` (PRs #1/#2) ainda presentes no remoto; limpeza exige aprovacao explicita por branch.

## Pendente

- [ ] **MEDIA** Onda de estruturacao P0/P1/P2 conforme `repo-structure-standard.md` (CEO agenda), reaproveitando `test/` e workflows existentes.
- [ ] **BAIXA** Triar/deletar branches remotas ja mergeadas com aprovacao explicita.

## Baseline

- 2026-12-12: inspecao somente-leitura + este backlog. Suites proprias rodam via workflow `test-openbot-bridge.yml`; gate local `verify` inexistente (finding MEDIA). Nenhuma logica de produto alterada.
