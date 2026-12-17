# Docs index — ai-agent-bridge

## Estado honesto
Bridge local-first implementado e testado (contratos, policy, store, runners, CLI com `cancel`/`reconcile`); NÃO existe: adapter Orca (só ADR-0002 proposto), relay/webhook, geração real verificada por provider financiado, CI remota verde (billing bloqueia os jobs).

## Operação / status
- `IMPLEMENTATION-STATUS.md` = matriz AC→teste (não é backlog); `backlog.md` = pendências; não duplicar status entre os dois.
- [Implementation status / matriz verificada](operations/IMPLEMENTATION-STATUS.md)
- [Environment baseline](operations/env-baseline.md)
- [Verification](operations/verification.md)
- [Backlog / pendências](operations/backlog.md)
- [AIOX runtime policy](operations/aiox-runtime.md)
- [Release / versionamento](operations/release-policy.md)

## Arquitetura
- [Architecture](architecture/ARCHITECTURE.md)
- [ADR-0001 — Transporte relay assinado HMAC (proposto)](architecture/ADR-0001-hmac-relay-transport.md)
- [ADR-0002 — Contrato do Orca adapter, worker supervisionado (proposto)](architecture/ADR-0002-orca-adapter-contract.md)

## Segurança
- [Security model (design do bridge)](security/SECURITY-MODEL.md)
- [SECURITY (reporte de vulnerabilidade)](../SECURITY.md)

## Reports
Históricos, ponto-no-tempo (ver `reports/README.md` para a exceção do review interno):
- [DELIVERY v0.1](reports/DELIVERY-v0.1.md)
- [DELIVERY v0.1 investigation](reports/DELIVERY-v0.1-INVESTIGATION.md)
- [Filesystem capabilities (2026-12-11)](reports/FILESYSTEM-CAPABILITIES-2026-12-11.md)
- [Verification final (2026-12-11)](reports/VERIFICATION-FINAL-2026-12-11.md)
- Review 2026-12-12 (inventário/auditoria/revisão) — documento interno movido ao vault privado (`e6051c2`); não versionado neste repo.

## Fora de docs/
- [CHANGELOG](../CHANGELOG.md) · [CONTRIBUTING](../CONTRIBUTING.md) · [SECURITY (reporte)](../SECURITY.md) · runtime AIOX vendorizado em `.aiox-core/` (congelado, fora de escopo de manutenção)

## Convenção
`operations/` = fonte viva (editável, caminho fixo sem data); `reports/` = evidência datada (não reescrever, só acrescentar novos reports).
