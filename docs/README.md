# Docs index — gpt-openbot-bridge

## Operacao / status
- [Backlog / pendencias](operations/backlog.md)
- [Verification (gate local e cobertura)](operations/verification.md)
- [Environment baseline](operations/env-baseline.md)
- [AIOX runtime policy](operations/aiox-runtime.md)
- [Contrato de retorno spec -> result v1](operations/return-contract.md) — canais, schema, STATUS e instrucao pronta da rotina produtora
- [Loop GPT (web)](operations/gpt-loop.md) — como o ChatGPT gratuito le/escreve sem API paga
- [Orca comandante](operations/orca-commander.md) — protocolo local (Orca opera/monitora a ponte)

## Protocolos
- Os três documentos acima (contrato de retorno, loop GPT, Orca comandante) são protocolos de consumo da ponte, não status operacional. Status vivo: backlog + verification.

## Segurança
- [Security model](security/README.md) — semântica de entrega (200/202 = aceito, não executado) e regras de secret.

## Arquitetura
- [Architecture](architecture/ARCHITECTURE.md) — componentes, jornada da spec,
  opcoes de arquitetura avaliadas e plano em fases (Opcao A recomendada).
- [ADR-0001](architecture/ADR-0001-claim-ledger-git.md) — claim ledger no git: um unico produtor por spec; `execution_target` obrigatorio em specs novas
- [ADR-0002](architecture/ADR-0002-status-single-writer.md) — STATUS.md com escritor unico (`append-status.mjs`)
- [ADR-0003](architecture/ADR-0003-single-scheduler-owner.md) — um scheduler dono por location (background service)
- [ADR-0004](architecture/ADR-0004-operational-visibility.md) — painel operacional (`ops-status.mjs`), git em lote, MCP stdio com `-NoProfile`
- [ADR-0005](architecture/ADR-0005-free-model-standard.md) — modelo free padronizado: `openrouter/openrouter/free` em tudo
- [ADR-0006](architecture/ADR-0006-execution-classes-checkpoint.md) — classes de execucao separadas; manutencao diaria com checkpoint por repo
- [ADR-0007](architecture/ADR-0007-webhook-first-workspace-pinned.md) — webhook primeiro, polling reconcilia; workspace pinado por repo

## Reports (historicos, ponto-no-tempo)
- [Reports](reports/README.md) — evidencia datada; a auditoria de 2026-12-12 foi movida para vault privado (fora da arvore publica)

## Fora de docs/
- Specs: [`agents/specs/`](../agents/specs/README.md) (convencao e limitacoes do contrato)
- Results: [`results/`](../results/README.md) (retornos gravados pelo OpenBot)
- [SECURITY (reporte de vulnerabilidade)](../SECURITY.md) — politica de reporte;
  nao confundir com modelo de ameacas.
- [CHANGELOG](../CHANGELOG.md) · [CONTRIBUTING](../CONTRIBUTING.md)

> Convencao: `operations/` = fonte viva; `reports/` = evidencia datada
> (nao reescrever, so acrescentar novos reports).
