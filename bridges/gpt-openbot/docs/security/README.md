# Segurança — gpt-openbot-bridge

> Política de reporte de vulnerabilidade: ver `../../SECURITY.md`. Este
> documento é o modelo de design (semântica de falha); secrets vivem apenas
> em GitHub Actions secrets, nunca no repo.

## Semântica de entrega

- Evento `agent.spec.updated` assinado com HMAC e entregue à rotina
  OpenBot (`gpt-spec-hook`).
- HTTP `200`/`202` = **aceito pela hook**, não executado. Execução é provada
  pelo result@1 commitado em `results/` (polling), não pelo status HTTP.
- Falha de autenticação (401) = secret divergente entre GitHub e rotina;
  diagnóstico completo em `docs/operations/homologation-2026-12-13.md`.

## Regras

- Nunca commitar valores de `OPENBOT_WEBHOOK_URL`/`OPENBOT_WEBHOOK_SECRET`
  nem copiar secrets entre ambientes sem rotação registrada.
- `test/fixtures/exemplo.json` é fixture de teste (movida para fora do path
  de produção na Fase 2, 2026-12-13); não é dado operacional nem dispara entrega.
