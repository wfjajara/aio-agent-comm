# Manutenção completa — 2026-12-13

Prompt: `aiox-prompt-manutencao-completa` v1.1.0 (playbook). Alvo (regra 0a): repo atual `ai-agent-bridge` (sessão dentro do git). Revisão multiagente somente-leitura em 4 lentes (arquitetura, QA/dev, segurança, produto/estrutura), consolidação pelo orquestrador, execução de 1 escritor.

## Resultado

- 0 CRÍTICA/P0 confirmados. Correções seguras aplicadas e validadas; itens de design/estrutura e decisões do owner registrados no backlog (não executados silenciosamente).
- Gates finais: `npm run check` OK (23 arquivos), `npm run verify` ALL OK (81/81 testes, 11 arquivos, guards novos OK). Plant-test: U+FFFD plantado em README → verify FAIL → restaurado.

## Aplicado (evidência)

| Área | Mudança | Evidência |
|---|---|---|
| Segurança | Child-env allowlist no OpenCodeRunner | `buildChildEnv`; teste em `tests/security-hardening.test.js` |
| Segurança | Deny `.env` para `grep` (regras+policies+probes) | `buildBridgePermissions`/`buildBridgePolicies`; teste de avaliação |
| Segurança | Redaction central na persistência (service), padrões ampliados | `src/runners/runner.js`, `src/services/taskService.js`; testes |
| Segurança | Revalidação de policy no `execute()` (expiry/allowlist atuais) | `taskService.js`; teste com `maxAuthAgeMs` |
| Segurança | Guard option-injection agent/model/session; cap 10 MiB output | `opencodeRunner.js`, `src/contracts/task.js`; testes |
| QA | `reconcile --older-than-ms` inválido → exit 2; `now` injetado respeitado; data inválida = skip | `bridge.js`, `taskService.js`; testes cli/hardening |
| QA | CLI `cancel --reason` persiste a razão | `bridge.js`; teste cli |
| Estrutura | Verify: check explícito + guards estate (reports, links, .env tracked, ADR dup, U+FFFD); check-syntax anti-vácuo | `scripts/verify.mjs`, `scripts/check-syntax.mjs`; plant-test |
| Estrutura | `docs/README.md` template 7 seções; `docs/reports/README.md` exceção; CI step `npm run check`; `.gitignore` ampliado | arquivos citados |
| Docs | Drift corrigido: spawn≠execFile, `.locks`, `≤`, expiry fora do “futuro”, repo público no SECURITY.md | README, ARCHITECTURE, SECURITY-MODEL, SECURITY.md |
| GitHub | PRs vendor #12–#15 fechados sem merge (escopo Dependabot raiz+actions) | `gh pr close` 2026-12-13 |

## Não executado / bloqueado (registrado no backlog)

- **Probe binário real inconclusivo (P1)**: `verifyEffectivePermissions` vs `opencode v2.5.1` falhou fechado com todas as probes `allow` (envelope não carregado), idêntico com env completo e workspace limpo — não é regressão da allowlist. Grep-`.env` empírico segue incomprovado; testes cobrem avaliação de regras.
- **Decisões do owner**: visibilidade pública vs PVR; review interno alcançável no histórico público; settings (`non_provider_patterns`, validity checks, code-scanning, branch protection).
- **Design P2**: races cross-process stale-object e lock owner-blind (test-first); runner que ignora AbortSignal.
- **Estrutural P2**: migração ADRs → `docs/decisions/`; split `opencodeRunner.js` (477 linhas) pré-Orca; reformatação do backlog ao padrão estate.
- **Externos já conhecidos**: CI remota bloqueada por billing; E2E com geração bloqueado por saldo Anthropic/DeepSeek; adapter Orca gated pela ADR-0002.
