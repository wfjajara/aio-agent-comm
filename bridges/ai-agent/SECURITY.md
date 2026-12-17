# Política de Segurança

## Reportando uma vulnerabilidade

Este repositório é **público** no GitHub (visibilidade verificada via API em 2026-12-13) e mantido por um único owner; `package.json` `"private": true` é apenas o flag npm, não a visibilidade do repo. O GitHub Private Vulnerability Reporting ainda não está habilitado. Para reportar uma vulnerabilidade, **não abra uma issue pública com detalhes exploráveis**. Contate o mantenedor pelo perfil no GitHub
(<https://github.com/wfjajara>) com descrição, passos para reproduzir (sem segredos reais —
use valores fictícios) e, se houver, logs ou provas de conceito. Decisão sobre visibilidade/PVR está registrada como pendência do owner no backlog.

> O desenho de segurança do bridge (invariantes, enforcement de permissões) vive em
> [`docs/security/SECURITY-MODEL.md`](docs/security/SECURITY-MODEL.md) — isto aqui é a
> política de reporte, não o modelo de ameaças.

## Escopo de interesse

- exposição de segredos em código/workflows/artefatos;
- bypass de autorização/política (allowlist, capabilities, expiração);
- execução fora do envelope de permissões declarado (shell/push/rede indevidos);
- escrita fora do workspace autorizado pelo runner.
