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

## 2. Principais contratos implementados

- **Task v1.0** — `id` seguro (anti-traversal), `project_id`, `workspace_dir` absoluto, `operation` ∈ inspect/run_tests/edit/custom, `prompt`, `executor`, `limits.timeout_ms` (default 120s, teto 900s), `authorization {decision:"approved", authorized_by, authorized_at}` obrigatórios.
- **Result v1.0 + Eventos** — status `succeeded|failed|timeout|cancelled|unknown`; eventos `task.created → completed` em JSONL por tarefa.
- **State machine** — `CREATED → AUTHORIZED|REJECTED → RUNNING → COMPLETED|FAILED|TIMEOUT|UNKNOWN|CANCELLED`; transições ilegais lançam `TransitionError`; terminais não transitam.
- **Policy** — negação por padrão: diretório fora da allowlist, executor/operação não listados, timeout acima do teto ou autorização ausente/não-aprovada → `REJECTED`, zero execução.
- **Runner interface** — `run(ctx) -> {status, output, error?, exitCode?, sessionId?}`, abort-aware, sem retry em nenhuma camada.

## 3. OpenCode Runner (regras de implementação, todas cumpridas)

`execFile` com argv separados (nunca shell, nunca `--auto`), binário via `OPENCODE_BIN` (executável único), cwd = diretório autorizado da tarefa, timeout com kill da árvore de processos (Windows `taskkill /T /F`; POSIX process-group), captura de `opencode run --format json` (JSON ou NDJSON) com caps de saída e **redação de segredos**, extração de `session_id`, retomada via `--session`, mapeamento honesto exit≠0→`failed`, timeout→`timeout`, abort externo→`cancelled`, exit 0 não-parseável→`unknown` — **sem repetição automática**.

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
