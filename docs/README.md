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
