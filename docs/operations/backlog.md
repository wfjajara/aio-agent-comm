# Backlog operacional - gpt-openbot-bridge

Documento vivo de pendencias (padrao P1 do `aio-setup-playbook/aiox/repo-structure-standard.md`).
Criado pelo ciclo diario `repo-maintainer` em 2026-12-12 (correcao documental segura, sem mudanca de produto).

## Daily inspection 2026-12-12 (repo-maintainer)

- Inspected: branch `main` sync 0/0, working tree clean, sem stash/conflitos, `.env` nao rastreado, ultimo commit `d808496`. Workflows proprios presentes (`openbot-spec.yml`, `test-openbot-bridge.yml`) e pasta `test/` existente.
- **MEDIA - estrutura P0/P1 ausente**: sem `docs/README.md`, `docs/operations/*` (alem deste arquivo), `CHANGELOG.md`, `LICENSE`, `.editorconfig`, `.nvmrc`, `scripts/verify.*` (gate local unico). Estruturacao em onda propria, com aprovacao do CEO; nao duplicar os workflows existentes.
- **ALTA (externa, herdada)**: alertas Dependabot em snapshot vendorizado `.aiox-core/health-dashboard` (64 no default branch segundo o GitHub no push deste ciclo) — tratar via upgrade do snapshot/bind validado, nao por edicao manual sem teste.
- **BAIXA**: branches remotas `feat/event-driven-*`/`fix/event-driven-*` ainda presentes no remoto; limpeza exige aprovacao explicita por branch. (Correcao 2026-12-12: so `feat/…` esta mergeada; `fix/…` nao — ver secao Revisao abaixo.)

## Pendente

- [x] **MEDIA** Onda de estruturacao P0/P1 adaptada (CEO autorizou 2026-12-12): docs index/operations/architecture, CHANGELOG, LICENSE, .editorconfig/.nvmrc/.gitattributes, `scripts/verify.mjs`, `package.json` minimo. Reaproveitados `test/` e workflows existentes.
- [x] **BAIXA** Branch remota merged `feat/event-driven-openbot-communication-2026-12-07` (@1371ba7, PR #1) deletada em 2026-12-12 com SHA registrado (recriavel). Correcao ao registro anterior: `fix/event-driven-webhook-hardening-2026-12-07` **nao** esta mergeada (3 commits unicos, base pre-PR#1) — molde da Fase 1 da arquitetura, nao deletar sem salvage.

## Revisao manual multi-lente 2026-12-12 (raio-x)

- Inventario/auditoria/revisao completos em `docs/reports/REVIEW-2026-12-12-INVENTORY-AUDIT.md`; plano de arquitetura (Opcoes A/B/C, fases) em `docs/architecture/ARCHITECTURE.md`.
- Corrigido: replay `workflow_dispatch` quebrado (before vazio), timeout 10s por tentativa no fetch, triggers do workflow de teste incluindo `main`, gate local `npm run verify` (10/10), Node pinado 24 nos dois workflows, `.env.example` anotado (vars reais = Actions secrets), `.gitignore` de credenciais, `dependabot.yml` agrupado, `core-config.yaml` Windows, README honesto (sem schema; dois canais webhook x polling externo).
- **ALTA (externa):** billing GitHub — test workflow 5/5 failure, 0 runs em `main`, jobs not started; protection 403 no plano. Gate valido = local.
- **Arquitetura Fase 1 (proxima onda deliberada):** testes de caracterizacao + extrair orquestracao do heredoc para `scripts/notify-openbot.mjs` (molde: branch `fix/event-driven-webhook-hardening-2026-12-07`, politica 429 da main preservada; nao mergear como esta).
- **Arquitetura Fase 2:** schema de spec aditivo + validacao em PR; mover `exemplo.json` (fixture hoje em path de producao); decidir evento de spec deletada (hoje orfa no OpenBot) e `deliveryId` content-addressed apos confirmar dedupe/TTL no OpenBot.
- **Dependabot:** 15 PRs abertos sobrepostos (#15x#16, #6x#18) + majors tar8/glob14 — triar/descartar duplicados e so mergear com CI executada (apos billing); escopo vendor via snapshot.
- **Decisoes CEO:** estado real da rotina OpenBot (pausada x polling) e quem escreve `results/`; rotacionar/remover secrets ociosos DROPBOX_*/NOTION_*; canal de reporte em SECURITY.md (contato/SLA).
- **Higiene:** renormalizacao EOL standalone; pin de actions por SHA; retencao de artefato; cobertura de vetor HMAC exato e erro de rede nos testes.

## Baseline

- 2026-12-12: inspecao somente-leitura + este backlog. Suites proprias rodam via workflow `test-openbot-bridge.yml`; gate local `verify` inexistente (finding MEDIA). Nenhuma logica de produto alterada.
