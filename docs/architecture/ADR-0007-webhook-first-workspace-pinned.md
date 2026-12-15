# ADR-0007 — Webhook primeiro, polling reconcilia; workspace pinado

Status: Aceito — 2026-12-15

## Contexto

O loop local de pull (`git fetch` + scan) era tratado como canal
primario, e o OpenCode era frequentemente aberto na home do usuario
(`C:\Users\WFJA`) como location — boot de 6–9s varrendo a arvore
inteira (inclusive pastas de sistema e outros apps) e superficie de
erro enorme para um contexto que deveria ser um repo.

## Decisao

1. Webhook-first: o evento `agent.spec.updated` (GitHub Actions
   `openbot-spec.yml`, rotina `gpt-spec-hook`) e o ack imediato
   (validacao-only, nunca escreve no repo). O polling
   (`gpt-spec-watch`, 3 min) continua o unico produtor de results.
   O watcher local e apenas reconciliacao/notificacao — nunca
   produtor.
2. Workspace pinado por projeto: sessao OpenCode sempre aberta dentro
   de um repositorio (location = repo). Nunca abrir na home; o
   `~/.config/opencode/AGENTS.md` global registra a regra.
   Automações shell sempre fazem `Set-Location` explicito para o repo.

## Consequencias

- Latencia de ack nao depende de tick de polling.
- Boot, watchers e locks restritos ao repo do location.
