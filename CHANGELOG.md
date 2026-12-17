# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).
Repo novo, sem tags/releases ainda.

## [Unreleased]

### Added
- Criação do hub documental `aio-comms-hub` (aprovação do CEO 2026-12-16,
  avaliação Aria/architect + Gage/devops — veredito "aprovar com ressalvas").
- `README.md` com índice definitivo e tabela "quem executa o quê";
  aviso anti-colisão com `aio-hub` (app existente).
- `CHANNELS.md` com matriz dos 3 canais (local, canal 1, canal 2) +
  previsão dos canais Claude/Cloud, coluna `last reviewed`.
- Importação (movimentação, não cópia) dos docs do canal local a partir de
  `gpt-openbot-bridge/docs/operations/`: `orca-cli-local-channel.md` e
  `orca-cli-local-diagrams.md` (origem: commits `2f252d7`, `947ce1f`).
- `AGENTS.md` e `CONTRIBUTING.md` com escopo travado (docs-only, anti-segredo,
  hub indexa e nunca duplica contrato mutável).
- CI mínima: markdown link check (lychee) + gitleaks.
- Proposta do Canal 3 (Claude → Orca/OpenBot): `channels/claude-code-local/`
  documenta que Claude Code local pode reusar o transporte do Canal 0
  (`openbot-cli`) sem código novo; opções A/B/C e decisões pendentes do CEO.
- **Canal 3 aprovado (Opção A) em 2026-12-17:** reuso do Canal 0 como canal
  local genérico. `CHANNELS.md`/`README.md` atualizados — Canal 0 renomeado
  para "CLI local genérico" e Canal 3 marcado funcional via reuso. Runbook
  adicionado ao `CLAUDE.md` global do CEO (fora deste repo).
