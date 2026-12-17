# AIOX runtime policy — ai-agent-bridge

- **Versão instalada:** 5.4.1 (`project-development`), instalada em 2026-12-11.
- **Fonte:** Synkra AIOX (`aiox-core install --quiet --merge --ide claude-code`).
- **Diretórios versionados pelo install:** `.aiox-core/`, `.claude/`, `.agents/`, `.codex/`, `.cursor/`, `.gemini/`, `.antigravity/`, `.kimi/`, `.github/agents/` (conforme modelo AIOX).
- **Política:** não editar manualmente artefatos gerados do runtime; atualizar via AIOX. Mudanças de produto vão em `src/`, `tests/`, `docs/`.
- **Verificação:** `type .aiox-core\version.json` (Windows) / conferir `version` e `mode`.
