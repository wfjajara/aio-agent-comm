# Resultado — auditoria-controles-secret-scanning-push-protection-dependabot-aio-digital-office-2026-12-14

## Resultado

**done** — auditoria estritamente read-only concluída; os quatro controles estão **habilitados** no estado observado em 2026-12-14T11:36:08Z.

## Resumo

Secret Scanning, Push Protection (configuração específica), Dependabot Alerts e Dependabot Security Updates: todos `enabled` no repositório `wfjajara/aio-digital-office`. Isso substitui o registro histórico "NÃO VERIFICADO" por limitação da integração anterior. Nenhuma alteração foi feita.

## Evidências

- `GET /repos/wfjajara/aio-digital-office` (HTTP 200): `security_and_analysis.secret_scanning.status="enabled"`, `secret_scanning_push_protection.status="enabled"`, `dependabot_security_updates.status="enabled"`.
- `GET /vulnerability-alerts` → HTTP **204** (Dependabot Alerts habilitado e acessível).
- `GET /automated-security-fixes` → HTTP 200 (endpoint acessível; evidência primária é o campo `security_and_analysis`).
- Agregados (sem conteúdo individual de alerta): Dependabot abertos = **30 (22 high, 8 medium)**; Secret Scanning abertos = **0**.
- HEAD observado: `main` @ `1199457c247c0ce009ec478b48092290490f420b`.
- Relatório também registrado na página canônica UAA-SEC-06 no Notion (2026-12-14).

## Pendências

- `secret_scanning_non_provider_patterns="disabled"` e `secret_scanning_validity_checks="disabled"` — cobertura complementar do Secret Scanning desligada (não invalida o controle principal).
- 30 alertas Dependabot seguem abertos — controle ligado ≠ vulnerabilidade corrigida; correção é tarefa separada.
- Auditoria é um retrato de 2026-12-14T11:36Z.
