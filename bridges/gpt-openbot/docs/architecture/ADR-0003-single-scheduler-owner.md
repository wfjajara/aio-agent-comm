# ADR-0003 — Um scheduler dono por location (background service)

Status: Aceito — 2026-12-15

## Contexto

Cada servidor `serve` de sessao sobe com scheduler proprio disputando o
mesmo SQLite do OpenCode: 301 erros `database is locked` e 117 falhas de
scheduler nas ultimas 6000 linhas do log em 2026-12-15, com 23 processos
`opencode.exe` vivos (varias arvores ACP/serve ociosas de 70–120 min).

## Decisao

1. O background service (`opencode service`) e o unico scheduler dono:
   automacoes rodam nele. Sessoes interativas nao devem manter
   servidores `serve` ociosos disputando o banco.
2. Sessao ociosa (CPU ~zero na janela de amostragem, sem sessao ativa
   recente) deve ser fechada. Nunca matar a arvore da sessao corrente
   nem a do service (ancestralidade + pid do `/api/info`).
3. Inventario periodico automatizado: `scripts/audit-opencode-processes.ps1`
   (somente relatorio por padrao; `-KillIdle` e manual/supervisionado,
   nunca agendado sem supervisao), agendado semanalmente via automacao.

## Consequencias

- Contencao de banco cai estruturalmente, nao por limpeza manual.
- Chats de arvores encerradas aparecem desconectados ate reabrir; o
  historico persiste no banco.
