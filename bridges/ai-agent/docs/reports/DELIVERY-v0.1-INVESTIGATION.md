# Investigação Documental — `docs/reports/DELIVERY-v0.1.md` (AI-Agent-Bridge)

- **Data:** 2026-12-11
- **Modo:** somente leitura — nenhum arquivo foi editado, restaurado, descartado ou commitado durante a investigação; o `aio-framework` não foi tocado e nenhum remoto foi configurado.

## 1. Diff completo (`git diff -- docs/reports/DELIVERY-v0.1.md`)

```diff
diff --git a/docs/reports/DELIVERY-v0.1.md b/docs/reports/DELIVERY-v0.1.md
index 4449197..d96f0b1 100644
--- a/docs/reports/DELIVERY-v0.1.md
+++ b/docs/reports/DELIVERY-v0.1.md
@@ -24,7 +24,9 @@ AI-Agent-Bridge/
 ÔööÔöÇÔöÇ tests/        contracts ┬À policy ┬À store ┬À runners ┬À service ┬À cli (.test.js)
 ```
 
-## 2. Principais contratos implementados
+## 3. OpenCode Runner (regras de implementa├º├úo, todas cumpridas)
+
+`execFile` com argv separados (nunca shell, nunca `--auto`), bin├írio via `OPENCODE_BIN` (execut├ível ├║nico), cwd = diret├│rio autorizado da tarefa, timeout com kill da ├írvore de processos (Windows `taskkill /T /F`; POSIX process-group), captura de `opencode run --format json` (JSON ou NDJSON) com caps de sa├¡da e **reda├º├úo de segredos**, extra├º├úo de `session_id`, retomada via `--session`, mapeamento honesto exitÔëá0ÔåÆ`failed`, timeoutÔåÆ`timeout`, abort externoÔåÆ`cancelled`2. Principais contratos implementados
 
 - **Task v1.0** ÔÇö `id` seguro (anti-traversal), `project_id`, `workspace_dir` absoluto, `operation` Ôêê inspect/run_tests/edit/custom, `prompt`, `executor`, `limits.timeout_ms` (default 120s, teto 900s), `authorization {decision:"approved", authorized_by, authorized_at}` obrigat├│rios.
 - **Result v1.0 + Eventos** ÔÇö status `succeeded|failed|timeout|cancelled|unknown`; eventos `task.created ÔåÆ completed` em JSONL por tarefa.
@@ -32,9 +34,7 @@ AI-Agent-Bridge/
 - **Policy** ÔÇö nega├º├úo por padr├úo: diret├│rio fora da allowlist, executor/opera├º├úo n├úo listados, timeout acima do teto ou autoriza├º├úo ausente/n├úo-aprovada ÔåÆ `REJECTED`, zero execu├º├úo.
 - **Runner interface** ÔÇö `run(ctx) -> {status, output, error?, exitCode?, sessionId?}`, abort-aware, sem retry em nenhuma camada.
 
-## 3. OpenCode Runner (regras de implementa├º├úo, todas cumpridas)
-
-`execFile` com argv separados (nunca shell, nunca `--auto`), bin├írio via `OPENCODE_BIN` (execut├ível ├║nico), cwd = diret├│rio autorizado da tarefa, timeout com kill da ├írvore de processos (Windows `taskkill /T /F`; POSIX process-group), captura de `opencode run --format json` (JSON ou NDJSON) com caps de sa├¡da e **reda├º├úo de segredos**, extra├º├úo de `session_id`, retomada via `--session`, mapeamento honesto exitÔëá0ÔåÆ`failed`, timeoutÔåÆ`timeout`, abort externoÔåÆ`cancelled`, exit 0 n├úo-parse├ívelÔåÆ`unknown` ÔÇö **sem repeti├º├úo autom├ítica**.
+## , exit 0 n├úo-parse├ívelÔåÆ`unknown` ÔÇö **sem repeti├º├úo autom├ítica**.
 
 ## 4. Testes executados (resultados reais)
 

```

## 2. Histórico das últimas alterações (`git log -5 --oneline -- docs/reports/DELIVERY-v0.1.md`)

```text
a6fb639 docs: add v0.1 delivery report

```

Um único commit na história do arquivo — o que o criou. A alteração atual é exclusivamente de working tree (não-staged), posterior a esse commit.

## 3. Conteúdo atual do documento (`Get-Content docs/reports/DELIVERY-v0.1.md -Raw`)

```markdown
# AI Agent Bridge v0.1 — Relatório de Entrega

- **Local:** `C:\Users\WFJA\AI-Agent-Bridge` (criado do zero — o diretório não existia)
- **Git:** inicializado apenas dentro do projeto, branch `main`, commit inicial `638e798`, working tree limpa, sem remoto e sem push. Nenhum outro projeto foi alterado nesta entrega¹.

## 1. Árvore de arquivos (22 arquivos)

```text
AI-Agent-Bridge/
├── package.json                  # zero dependências externas (Node stdlib only)
├── .gitignore                    # node_modules/, .bridge-data/, *.log
├── README.md
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SECURITY.md
│   └── IMPLEMENTATION-STATUS.md
├── src/
│   ├── contracts/  task.js · result.js · stateMachine.js
│   ├── policy/     policy.js
│   ├── store/      store.js
│   ├── runners/    runner.js · mockRunner.js · opencodeRunner.js
│   ├── services/   taskService.js
│   └── cli/        bridge.js
└── tests/        contracts · policy · store · runners · service · cli (.test.js)
```

## 3. OpenCode Runner (regras de implementação, todas cumpridas)

`execFile` com argv separados (nunca shell, nunca `--auto`), binário via `OPENCODE_BIN` (executável único), cwd = diretório autorizado da tarefa, timeout com kill da árvore de processos (Windows `taskkill /T /F`; POSIX process-group), captura de `opencode run --format json` (JSON ou NDJSON) com caps de saída e **redação de segredos**, extração de `session_id`, retomada via `--session`, mapeamento honesto exit≠0→`failed`, timeout→`timeout`, abort externo→`cancelled`2. Principais contratos implementados

- **Task v1.0** — `id` seguro (anti-traversal), `project_id`, `workspace_dir` absoluto, `operation` ∈ inspect/run_tests/edit/custom, `prompt`, `executor`, `limits.timeout_ms` (default 120s, teto 900s), `authorization {decision:"approved", authorized_by, authorized_at}` obrigatórios.
- **Result v1.0 + Eventos** — status `succeeded|failed|timeout|cancelled|unknown`; eventos `task.created → completed` em JSONL por tarefa.
- **State machine** — `CREATED → AUTHORIZED|REJECTED → RUNNING → COMPLETED|FAILED|TIMEOUT|UNKNOWN|CANCELLED`; transições ilegais lançam `TransitionError`; terminais não transitam.
- **Policy** — negação por padrão: diretório fora da allowlist, executor/operação não listados, timeout acima do teto ou autorização ausente/não-aprovada → `REJECTED`, zero execução.
- **Runner interface** — `run(ctx) -> {status, output, error?, exitCode?, sessionId?}`, abort-aware, sem retry em nenhuma camada.

## , exit 0 não-parseável→`unknown` — **sem repetição automática**.

## 4. Testes executados (resultados reais)

```text
node --test   →  ℹ tests 37 · pass 37 · fail 0
```

Cobertura: contratos (defaults, rejeições de auth/operação/path/timeout/prompt, máquina de estados), policy (allowlist, traversal `..`, prefixo-irmão, executor/operação/timeout), store (roundtrip, ordem, guard de traversal, atomicidade), runners (mock success/fail/unknown/hang+abort; OpenCode com spawner fake: argv exato com prompt contendo metacaractere como argumento único, flags de sessão/modelo/agent, mapeamentos de erro/timeout/abort/unknown, `OPENCODE_BIN`), service (contrato inválido não persiste, negado nunca chama runner, happy path com sessão/eventos persistidos, FAILED em exatamente 1 call, TIMEOUT, UNKNOWN, executor não registrado), CLI (init/submit/execute/status/result/events ponta a ponta via subprocesso em diretório temporário, submit negado → exit 3 persistido `REJECTED`, uso inválido → exit 2).

**Falhas:** nenhuma na suíte automatizada. Limitações conhecidas estão documentadas em `docs/operations/IMPLEMENTATION-STATUS.md` (controllers de cancelamento só em memória no processo; store sem locking — premissa single-process; `authorized_at` validado por formato, sem janela de expiração; resolução de path lexical, sem chase de symlink/realpath).

## 5. Estado do Git local

- Branch `main`, commit inicial `638e798` — *feat: AI Agent Bridge v0.1 — contracts, policy, store, runners, service, CLI*
- Working tree limpa após o commit; nenhum remoto configurado; nenhum push realizado.

## 6. IMPLEMENTADO vs TESTADO vs VERIFICADO

| | Estado |
|---|---|
| **Implementado** | Os 10 itens da primeira entrega (contratos de tarefa/resultado/eventos, máquina de estados, policy local, validação de escopo, persistência, interface universal de executor, MockRunner, OpenCodeRunner via subprocesso CLI, logs estruturados e documentação de segurança) + `TaskService` + CLI completa (`init/submit/execute/status/result/events/list`) |
| **Testado** | 37 testes automatizados verdes (`node --test`), stdlib apenas, sem rede e sem créditos de modelo |
| **Verificado** | Contrato/spawner da CLI do OpenCode (argv, JSON, sessão, timeout) via fake spawner injetável; CLI ponta a ponta com MockRunner em diretórios temporários |
| **Não verificado (explícito)** | Execução real contra o binário `opencode` com modelo (deliberadamente não consumida nesta entrega); integração Orca (supervisão/dispatch — fora do escopo v0.1 por desenho); instalação global via `bin` do npm (testado o entrypoint via `node src/cli/bridge.js`) |

## 7. Fora de escopo respeitado

Sem relay ChatGPT↔Orca, sem webhook/endpoint público/túnel, sem serviço headless, sem adaptadores Codex/Claude/Grok/Copilot, sem execução autônoma irrestrita e sem deploy — todos preparados como pontos de extensão atrás da interface de Runner e dos contratos versionados.

***

¹ *Transparência:* no primeiro comando desta implementação, um erro de diretório de trabalho atingiu o repo `aio-framework` (sobrescreveu `package.json`/`.gitignore` dele). Nada foi commitado lá; ambos foram restaurados na hora via `git checkout` e o estado final foi verificado limpo. Todos os comandos subsequentes usaram guard de diretório + caminhos absolutos.

```

## 4. Trechos duplicados, corrompidos ou reordenados

Um único hunk (linhas 24–37 na versão atual). Nada fora dele mudou:

1. **Reordenação:** a seção `## 3. OpenCode Runner` foi movida para **antes** dos bullets da seção 2 (contratos), quebrando a numeração sequencial (3 antes de 2).
2. **Cabeçalho colado no parágrafo:** o fim do parágrafo da seção 3 termina em `` `cancelled` `` e emenda diretamente no texto `2. Principais contratos implementados` — sem newline, sem ponto final, sem o heading `##` da seção 2.
3. **Fragmento órfão como heading:** após os bullets de contratos, restou a linha `## , exit 0 não-parseável→`unknown` — **sem repetição automática**.` — que é o **final do parágrafo da seção 3** convertido em título espúrio.
4. **Nenhuma perda de conteúdo:** todas as frases existem nas duas versões; é rearranjo + quebra de parágrafo, não adição/remoção de informação.

## 5. Possível origem da alteração (somente com evidência)

- A alteração é **não-commitada e posterior ao único commit do arquivo** (`a6fb639`); o padrão (bloco movido + parágrafo partido em dois pontos) é compatível com **movimentação manual de bloco em editor** (recortar/inserir seção no meio da anterior).
- **Não há evidência** nos comandos executados que identifique autor, ferramenta ou horário — qualquer atribuição além disso seria especulação e está expressamente evitada aqui.

## 6. Proposta de correção (preservando o conteúdo válido — não executada)

Como o diff **não adiciona nenhuma informação nova** (só reordena/quebra o que já está no HEAD), a correção preservadora é:

- **Opção A (recomendada):** restaurar a versão do HEAD — `git checkout -- docs/reports/DELIVERY-v0.1.md` (ou `git restore`). Resultado: documento íntegro, zero perda, porque todo o conteúdo válido já está commitado.
- **Opção B (manual, se quiser manter uma edição):** (1) remover o bloco `## 3…` inserido antes dos bullets; (2) restaurar o heading `## 2. Principais contratos implementados` antes dos bullets; (3) recolocar o parágrafo completo da seção 3 **depois** dos bullets, reunindo as duas metades (`…`cancelled`, exit 0 não-parseável→`unknown` — **sem repetição automática**.`) e apagar a linha-fragmento `## , exit 0…`.

---

**A inspeção foi somente leitura — nada foi editado, restaurado, descartado ou commitado.**
