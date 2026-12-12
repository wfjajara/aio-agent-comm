# AIOX runtime policy — gpt-openbot-bridge

- **Versao instalada:** 5.4.1 (`project-development`), instalada em 2026-12-11
  (`.aiox-core/version.json`).
- **Fonte:** Synkra AIOX (`aiox-core install --quiet --merge`).
- **Diretorios versionados pelo install:** `.aiox-core/`, `.claude/`, `.agents/`,
  `.codex/`, `.cursor/`, `.gemini/`, `.antigravity/`, `.kimi/`,
  `.github/agents/` (conforme modelo AIOX; ~98% dos arquivos rastreados).
- **Politica:** nao editar manualmente artefatos gerados do runtime; atualizar
  via AIOX. Mudancas de produto vao em `scripts/`, `test/`, `docs/`,
  `agents/specs/`, `results/`, `.github/workflows/`.
- **Excecao L3 padronizada (2026-12-12):** flags do `core-config.yaml` para
  este Windows — `docker_mcp: false`, `coderabbit_integration: false`
  (mesmo padrao de `aio-hub`/`aio-digital-office`/`ai-agent-bridge`).
- **Verificacao:** `type .aiox-core\version.json` (Windows) / conferir
  `version` e `mode`.
- **Deps do snapshot:** `.aiox-core` (3 alertas) e health-dashboard (14 antes
  do audit fix de 2026-12-12) sao escopo vendor — remediação via upgrade do
  snapshot ou PRs Dependabot triados, nao edicao manual de lock sem teste
  (ver backlog e `.github/dependabot.yml`).
