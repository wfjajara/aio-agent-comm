# Canal Orca ↔ OpenBot (CLI local) — mapa mental e fluxograma

Complemento visual de [`orca-cli-local-channel.md`](orca-cli-local-channel.md)
(relatório completo, 2026-12-16). O GitHub renderiza os blocos `mermaid`;
o Notion recebe o mesmo conteúdo em página própria.

---

## 1. Mapa mental

```mermaid
mindmap
  root((Canal Orca OpenBot - CLI local))
    Pre-requisito
      CEO ativa Local scripts
      OpenBot cria automation url token headers
      segredos nunca em repo
    CLI openbot-cli.mjs
      list --json so leitura
      run --wait --timeout 120s
      exit codes 0 a 5
    Testes 2026-12-16
      Readback 10 de 10 PASS
      Convocacao AG-ORCH PASS
      AG-21 429 cota FAIL
      fan-out 8 agentes pendente
    Limitacoes
      sem auditoria em results
      cota free do modelo
      somente este PC
      AG-05 e AG-06 sem rotinas
    Canais irmãos
      Canal 1 GPT para OpenBot
      Canal 2 GPT para Orca
      local Orca para OpenBot
```

## 2. Fluxograma — configuração e caminhos de execução

```mermaid
flowchart TD
    A[CEO ativa Local scripts no OpenBot] --> B[OpenBot cria automation url token headers em %APPDATA%]
    B --> C[openbot-cli.mjs autentica - exit 0]
    C --> D{Comando da CLI}
    D -->|list --json| E[14 agentes listados: 10 AIO + 4 stewards]
    D -->|run id ou nome msg --wait| F[1 turno executado no agente alvo]
    F --> G{Resultado do run}
    G -->|exit 0| H[OK - resposta do agente entregue]
    G -->|exit 1| I[Turno falhou]
    G -->|exit 2| J[Usage - comando invalido]
    G -->|exit 3| K[Aguardando pessoa]
    G -->|exit 4| L[Timeout]
    G -->|exit 5| M[OpenBot inacessivel]
    G -->|HTTP 429 quota free| N[Falha de cota - repetir apos reset diario]
    H --> O[Canal local - sem registro em results]
    O --> P[Resultado auditavel exige canal 1 OPENBOT_DIRECT]
    O --> Q[Ou canal 2 ORCA_LOCAL via ai-agent-bridge]
    E --> R[Teste 4.1 PASS]
    H --> S[Teste 4.2 PASS - AG-ORCH convocado]
    N --> T[Teste 4.3 FAIL - AG-21]
    T --> U[Fan-out 8 agentes - nao executado]
```

## 3. Fluxo da convocação (sequência)

```mermaid
sequenceDiagram
    participant CEO
    participant Orca as Orca OpenCode
    participant CLI as openbot-cli.mjs
    participant OB as OpenBot
    participant AG as AG-ORCH

    CEO->>Orca: pede convocacao da equipe aio-x
    Orca->>Orca: aviso local bot repo-maintainer msg_db486ac024e0
    Orca->>CLI: run AG-ORCH msg --wait --timeout 120s
    CLI->>OB: autentica via automation token
    OB->>AG: entrega mensagem - messageId 0b9b987d
    AG-->>OB: resposta read-only - 10 IDs + bloqueios
    OB-->>CLI: deliveryId 66405cb0 - exit 0
    CLI-->>Orca: JSON com resposta
    Orca-->>CEO: confirma recebimento e escopo read-only
```

---

## 4. Como ler

- **Mapa mental:** o que compõe o canal (pré-requisito, CLI, testes, limitações, canais irmãos).
- **Fluxograma:** da ativação "Local scripts" até o resultado, com todos os exit codes
  e o desvio 429 de quota.
- **Sequência:** o passo a passo real do teste 4.2 (convocação ao AG-ORCH).

Evidências e IDs: ver [`orca-cli-local-channel.md`](orca-cli-local-channel.md).
