# Canal Orca ↔ OpenBot via CLI local — relatório de configuração (2026-12-16)

**Status: PRONTO E TESTADO** (com ressalvas listadas em "Limitações").
**Operador:** CEO (WFJA) + sessão Orca/OpenCode.
**Classificação:** canal LOCAL, read-only por padrão; mutações exigem aprovação explícita do CEO.

Este documento registra, para o GPT (canal 1) e para qualquer operador, o que foi
feito para habilitar a comunicação direta **Orca (OpenCode) → OpenBot** neste PC.

---

## 1. Contexto — os três canais (não intercambiáveis)

| Canal | Quem fala | Transporte | Auditoria |
|---|---|---|---|
| **Canal local (este doc)** | Orca/OpenCode → OpenBot | `openbot-cli.mjs` (Local scripts) | sem registro em `results/` |
| Canal 1 | GPT → OpenBot | GitHub spec → webhook HMAC → AG-21 `gpt-spec-watch` | `results/STATUS.md` (este repo) |
| Canal 2 | GPT → Orca | spec `ORCA_LOCAL` no `ai-agent-bridge` | `results/STATUS.md` (via adaptador) |

O "Local scripts" ativado pelo CEO é o pré-requisito do **canal local**; ele não
afeta os canais 1 e 2.

## 2. Pré-requisito executado

1. CEO ativou **"Local scripts"** na interface do OpenBot.
2. Isso criou os arquivos de credencial em
   `C:\Users\WFJA\AppData\Roaming\OpenBot\automation\`:
   - `url` — endpoint local do OpenBot;
   - `token` — token de acesso (**segredo; não commitar, não expor**);
   - `headers` — cabeçalhos de autenticação (**segredo**).
3. Com esses arquivos presentes, a CLI local passa a autenticar (exit 0).

## 3. A CLI

- Binário: `C:\Users\WFJA\AppData\Local\Programs\OpenBot\resources\cli\openbot-cli.mjs`
- Comandos usados:
  - Leitura: `node openbot-cli.mjs list --json`
  - Execução: `node openbot-cli.mjs run <id|nome> "<mensagem>" --wait --timeout 120s --json`
- Códigos de saída: `0` ok · `1` turno falhou · `2` usage · `3` aguardando pessoa ·
  `4` timeout · `5` OpenBot inacessível.

## 4. Testes executados (2026-12-16)

### 4.1 Readback de agentes — PASSOU
`openbot-cli list --json` → **exit 0**, 14 agentes listados
(10 da equipe AIO + 4 stewards). Os 10 IDs da equipe aio-x:

| ID | Agente | Rotinas |
|---|---|---|
| `agent-0512d340-7f34-41af-9b5b-eaad34e7a7f8` | AG-01 \| AIO Digital CEO | 1 |
| `agent-9391058a-1def-4677-b21d-4120cc3d40cb` | AG-02 \| Chief of Staff | 1 |
| `agent-e6fbad16-922b-4efa-b4be-99aae729da6a` | AG-04 \| Chief Solution Architect | 1 |
| `agent-73949c74-6b9c-4ff1-9ffb-573d6fe0b800` | AG-05 \| Enterprise & Ecosystem Architect | **0** |
| `agent-397103c7-9a6e-480e-aaeb-a6b9a3dffb5f` | AG-06 \| Integration & Interoperability Architect | **0** |
| `agent-ddc7b0dc-404d-4dcb-8047-acf713bc4197` | AG-08 \| Program & Project Management Director | 1 |
| `agent-7ed10491-1c88-4c9b-a6a4-16656e52ff80` | AG-09 \| Document & Institutional Reconciliation | 1 |
| `agent-ebe72e02-d02a-42ac-b3c9-96407ab58726` | AG-17 \| Independent Assurance & Auditor | 1 |
| `agent-86cc7020-dba8-4ef1-9dbc-63a094555756` | AG-21 \| GitHub Integration & Communication | 2 |
| `agent-421b6021-27cc-4b3d-a239-90a6e24c182a` | AG-ORCH \| Central Orchestrator | 1 |

Também listados: Google Drive Steward, Box Steward, Notion Steward, Dropbox Steward.

### 4.2 Convocação da equipe aio-x ao AG-ORCH — PASSOU
- Mensagem de coordenação local Orca → bot `repo-maintainer`:
  fila `msg_db486ac024e0` (aviso local; não é canal de execução).
- Execução via CLI: `run` no AG-ORCH com `--wait`:
  - `messageId 0b9b987d-5c5f-4245-8db2-78708f7dcc5e`
  - `deliveryId 66405cb0-c44f-4af1-a27c-914c33426381`
- Resposta do AG-ORCH: **read-only confirmada**, listou os 10 IDs e os bloqueios.
  Nenhuma mutação foi executada (correto: sem `approved_by_ceo`).

### 4.3 Convocação ao AG-21 — FALHOU (cota, não configuração)
- `run` no AG-21 → **HTTP 429 OpenRouter `free-models-per-day`**:
  - `messageId 845d831c-c4c3-41c6-ade9-c59ec887bf02`
  - `deliveryId 712ef326-316d-4a37-99a9-a0bb3e14e4c3`
- Causa: quota free do modelo esgotada no dia. **Sem serviço pago** (regra do CEO).
- Ação: repetir após o reset diário da quota.

### 4.4 Fan-out para os outros 8 agentes — NÃO EXECUTADO
Depende do reset de quota do AG-21 e de confirmação do CEO. Mesmo comando,
um a um, com o mesmo corpo de mensagem.

## 5. Evidências correlatas

- Spec de configuração dos 10 agentes (canal 1) falhou com
  `failed 9d33a1f2` — "sem superfície nativa no executor":
  `results/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16-9d33a1f2.{md,json}`.
  A CLI local deste PC resolve a superfície que faltava ao executor.
- Corpo da convocação: cópia local temporária do envio (texto integral acima do item 4.2).
- Verificação do canal: `openbot-cli list --json` pode ser re-executado a qualquer
  momento para confirmar o estado atual (leitura, sem efeito colateral).

## 6. Limitações (conhecer antes de usar)

1. **Sem auditoria em `results/`** — o canal local não escreve no contrato v1.
   Resultado auditável exige canal 1 (`OPENBOT_DIRECT`) ou canal 2 (`ORCA_LOCAL`).
2. **Cota free do modelo** — qualquer `run` pode falhar com 429 (ver 4.3).
3. **Apenas este PC** — a CLI e as credenciais existem nesta máquina; não é um
   serviço remoto.
4. **Segredos** — `url`/`token`/`headers` nunca entram em repo, doc ou mensagem.
5. **AG-05 e AG-06 sem rotinas** e ausentes de parte da tabela fixa do AG-ORCH
   (pendência de configuração dos 10 agentes, ainda aberta).

## 7. Como reproduzir (runbook)

```powershell
# 1. Leitura (sem efeito colateral)
node "C:\Users\WFJA\AppData\Local\Programs\OpenBot\resources\cli\openbot-cli.mjs" list --json

# 2. Mensagem (1 turno, aguarda resposta)
node "C:\Users\WFJA\AppData\Local\Programs\OpenBot\resources\cli\openbot-cli.mjs" run "<id-ou-nome>" "<mensagem>" --wait --timeout 120s --json
```

Exit codes conforme seção 3. `Local scripts` deve estar ativo (arquivos em
`%APPDATA%\OpenBot\automation\` presentes).

---
*Gerado em 2026-12-16 pela sessão Orca/OpenCode do CEO. Somente leitura; nenhum
agente, perfil ou rotina foi criado/alterado/excluído nesta configuração.*
