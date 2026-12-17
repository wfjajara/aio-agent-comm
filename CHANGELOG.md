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
