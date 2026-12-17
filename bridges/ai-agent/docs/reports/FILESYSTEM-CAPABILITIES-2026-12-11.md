# AI Agent Bridge — filesystem capabilities: relatório final

**Sem commit, sem push, sem merge.** Branch `main` @ `4bd6add` (inalterado). `C:\Users\WFJA\orca\aio-framework` intacto (status vazio conferido ao fim). Nenhuma configuração global foi alterada.

## 1. Arquivos alterados (14)

`src/contracts/task.js`, `src/policy/policy.js`, `src/runners/opencodeRunner.js`, `src/runners/mockRunner.js`, `src/services/taskService.js`, `src/cli/bridge.js` (1 linha de HELP), `tests/contracts.test.js`, `tests/policy.test.js`, `tests/runners.test.js`, `tests/service.test.js`, `docs/security/SECURITY-MODEL.md`, `docs/architecture/ARCHITECTURE.md`, `docs/operations/IMPLEMENTATION-STATUS.md`, `README.md` (estes 4 também convertidos de cp1252 → UTF-8, sem mudança de conteúdo além dos travessões).

## 2. Mudanças implementadas

- **Contrato:** `filesystem.access ∈ {"read","read_write"}`; ausência = `"read"` (legado preservado, `resolveFilesystemAccess`); inválido reprova na validação; `authorization.approved_capabilities` validado como array de strings.
- **Política:** `read_write` exige `"filesystem.read_write"` em `approved_capabilities` (aprovação genérica não concede); `edit` sem `read_write` negado; `custom` sem isenção; contenção por `realpath` do ancestral existente (symlink/junction verificável); veredito expõe `filesystem_access`.
- **Serviço:** eventos incluem `filesystem_access`; guard em tempo de execução — capability inválida ou `edit` sem `read_write` termina `FAILED` **sem chamar o runner** (cobre tarefas legadas/adulteradas já `AUTHORIZED`).
- **OpenCodeRunner (suporte comprovado → implementado):** config por execução somente no env do filho (`OPENCODE_CONFIG_CONTENT` + `OPENCODE_DISABLE_PROJECT_CONFIG=1`, substituindo `OPENCODE_CONFIG*` herdados, sem tocar no `process.env` pai), `opencode run --standalone --agent <explícito>`, nunca `--auto`; envelope deny-by-default: leitura interna permitida, `edit` só no workspace em `read_write` (negado em `read`), `.env*` negado, e shell/external/web/subagent/skill/MCP/CodeMode negados **nas duas capabilities** (escrita nunca libera shell, exclusão, movimentação ou push); policies `tool.use` hard-deny correspondentes. Antes de rodar, o runner verifica a lista efetiva via `debug agents --standalone` (mesmo binário/env/cwd) e bloqueia fechado diante de qualquer divergência — logo, `read_write` **não** é executado sem isolamento verificável. Nenhum arquivo temporário é criado.

## 3. Testes executados (resultados reais)

`node --test` → **57 testes, 57 pass, 0 fail** (antes: 37). Cobertura nova atende aos itens 1–14 pedidos: legado read-only, `read` aceito, `read_write` sem aprovação específica negado (política **e** serviço sem chamar runner), com aprovação aceito, `edit` incompatível negado, fora-do-workspace/traversal negados (pré-existentes + canônicos), config read/write adequada no env do filho, config ausente/inválida/não verificável bloqueando antes do spawn de `run`, shell/push/external preservados negados em `read_write`, nenhuma alteração em workspace/env pai/configs. `git diff --check` → exit 0.

## 4. Evidência de aplicação das permissões (OpenCode v2.4.5 instalado)

- Binário real (`@opencode/cli@2.4.5`) reconhece `OPENCODE_CONFIG`, `OPENCODE_CONFIG_CONTENT`, `OPENCODE_CONFIG_DIR`.
- Probes: sem `--standalone` o serviço compartilhado **ignora** o env (0 matches); com `--standalone`, as três vias aparecem no `debug config`.
- Precedência provada: allow de `agents.build` no config do projeto é seguido pelo deny do `OPENCODE_CONFIG_CONTENT` (último match vence); `OPENCODE_DISABLE_PROJECT_CONFIG=1` remove as regras do projeto da lista efetiva.
- Prova com o código real do runner (spawner real só no `debug`, `run` interceptado — nenhum modelo chamado) contra workspace com `opencode.json` hostil (allow-all de edit/shell/external): verificação passou para legado-read, read e read_write.

Distinções mantidas: capability **declarada** ≠ aprovação **específica** ≠ **AUTHORIZED** interno ≠ permissão **efetiva** do OpenCode ≠ escrita real verificada. A última **não** é declarada: nenhum run real com modelo foi executado nesta entrega.

## 5. Limitações e riscos remanescentes

Config gerenciada de sistema/Console está acima do envelope (detectada pela verificação nos probes, não reescrita); plugins do config global do usuário são código confiável não-sandboxed; normalização de paths relativos é do OpenCode; hard links e remainders ainda inexistentes são residuais/lexicais; shell negado nas duas capabilities (inclusive `run_tests`); retomada de sessão sob `--standalone` não verificada ao vivo.

## 6. `git status --short`

14 arquivos ` M` listados no item 1 — nada staged, nada não-rastreado novo no repo (probes temporários foram removidos).

## 7. Diff resumido

`14 files changed, 867 insertions(+), 59 deletions(-)` — núcleo em `src/runners/opencodeRunner.js` (+310), política (+64), contrato/serviço/testes/docs conforme acima.
