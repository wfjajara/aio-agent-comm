# aio-openbot-healthcheck-2026-12-16 — resultado (diagnóstico read-only)

- **Resultado:** done (somente diagnóstico; protótipo Orca/OpenCode e revisão AG-17 pendentes)
- **Resumo:** gpt-spec-watch ativa, 3 min, executor AG-21 — não está pausada. O gargalo é serialização no chat do produtor: 6 ticks (00:04–00:19Z) skipped com run anterior em andamento e hook enfileirado atrás de turno longo. Esta spec é ORCA_LOCAL e aguardava o dispatcher local. Teste controlado executado com claim, sem repetir pings da Fase 2B e sem alterar permissões/credenciais/modelos.
- **Evidências:** ops-status 00:22:16Z (1 ORCA_LOCAL pendente @53db11e3, 0 OPENBOT_DIRECT); fetch/ff OK até 8191d4a; claim da94b06; `openbot-cli list` e `GET /v1/agents` (HTTP 200) confirmam AG-21.
- **Correção mínima:** turnos curtos no chat-produtor; instrução da rotina alinhada ao apêndice do contrato (claim + append-status); dispatcher Orca reivindica specs ORCA_LOCAL.
- **Pendências:** implementar protótipo healthcheck no ambiente Orca/OpenCode; revisão independente AG-17; readback da Nova instrução da rotina.
- **Comando local único (diagnóstico):** `node scripts/ops-status.mjs && node scripts/verify.mjs`
