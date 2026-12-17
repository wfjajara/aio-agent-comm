# Environment baseline — ai-agent-bridge

## Variáveis usadas pelo projeto

| Variável | Obrigatória | Default | Efeito |
|---|---|---:|---|
| `BRIDGE_DATA_DIR` | não | `./.bridge-data` | Diretório de persistência local (tasks/results/events/sessions) |
| `BRIDGE_POLICY_PATH` | não | `./.bridge-policy.json` (se existir) | Policy file carregada pelo CLI |
| `OPENCODE_BIN` | não | `opencode` | Caminho/nome do binário OpenCode usado pelo `OpenCodeRunner` |

## Variáveis internas (definidas pelo runner — não definir manualmente)

| Variável | Efeito |
|---|---|
| `OPENCODE_CONFIG_CONTENT` | Envelope de permissões efetivas montado pelo `OpenCodeRunner` por execução (somente no env do processo filho) |
| `OPENCODE_DISABLE_PROJECT_CONFIG=1` | Ignora config de projeto do OpenCode durante runs do bridge (somente processo filho) |

## Variáveis NÃO usadas pelo projeto

O `.env.example` anterior continha chaves genéricas do template AIOX (LLMs, Supabase, ClickUp, Sentry, Railway, Vercel etc.). **Não são lidas pelo ai-agent-bridge.** Não configure segredos aqui sem necessidade.

## Arquivos locais

- `.env` — local e **não é carregado automaticamente** pelo bridge (zero deps, sem dotenv): exporte as variáveis no shell; é gitignored, não commitar.
- `.env.example` — template mínimo do projeto (este baseline — a fonte de verdade).
- `.bridge-policy.json` — gerado por `node src/cli/bridge.js init` (allowlist local; revisar antes de aprovar tarefas).
- `.bridge-data/` — dados locais de execução (gitignored).

## Perfil de máquina

Caminhos/ambiente desta máquina: ver `C:\Users\WFJA\orca\projects\aio-setup-playbook\profiles\wfjajara-windows.md` (fonte única de perfil).
