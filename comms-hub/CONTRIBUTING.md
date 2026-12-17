# CONTRIBUTING — aio-comms-hub

## O que ENTRA

- Narrativa, diagramas, runbooks, medições de latência e incidentes dos canais.
- Atualizações da matriz `CHANNELS.md` (incluindo `last reviewed`).
- Checklist de onboarding de novo canal (quando o primeiro for criado).

## O que NUNCA entra (critério da avaliação Aria/Gage)

> **Se é insumo de CI/trancas/segredo ou output de execução, não sai do repo de código.**

- Código, workflows CI ou scripts das pontes (`gpt-openbot-bridge`, `ai-agent-bridge`).
- Specs que as trancas consomem (`ORCA_LOCAL`, `OPENBOT_DIRECT`, contratos HMAC, `claim-spec`).
- `results/STATUS.md` ou qualquer status runtime (é dado derivado de execução).
- Segredos/valores: `token`, `headers`, `.env`, DSNs — **nomes de arquivo/variável apenas**.
- ADRs de implementação de um repo específico (ficam nele; só ADR genuinamente cross-repo vem para cá).

## Fluxo

1. Agente ou CEO edita → commit direto em `main` (repo docs-only, sem branch protection no MVP).
2. CI (link check + gitleaks) precisa passar.
3. Mudança que afeta outro repo: avisar no CHANGELOG deste repo **e** no repo afetado.

## Template de incidente (quando `incidents/` existir)

```markdown
# YYYY-MM-DD — título
- Canal: <0|1|2|...>  ·  Repo dono: <repo>
- Impacto: <o que parou>
- Causa: <429 quota / config / código / ...>
- Evidência: <IDs de spec/result/delivery — nunca credencial>
- Ação: <o que foi feito / pendência>
```
