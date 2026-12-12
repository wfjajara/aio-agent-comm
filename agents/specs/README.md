# agents/specs — convencao e limitacoes

JSONs que disparam entrega real: **todo arquivo `*.json` aqui incluido**
(inclusive `exemplo.json`, fixture de teste) gera evento
`agent.spec.updated` no OpenBot a cada push em `main` que o altere
(`.github/workflows/openbot-spec.yml`). Nao coloque fixtures neste diretorio
sem querer entrega.

## Convencao observada (nao imposta por schema — ainda)

- Nome: `<slug>-ag21-<AAAA-MM-DD>.json` (excecoes: `exemplo.json`).
- Campos frequentes: `id`, `version`, `status`, `purpose`/`task` e timestamp
  (`created_at` na maioria; `createdAt` em uma spec — drift conhecido).
- 2 de 6 specs nao tem `id`/`version` (diagnostico e exemplo): hoje sao
  aceitas porque a validacao do workflow e so **sintaxe JSON + limite de
  64 KiB do envelope**. Quem valida semantica e o OpenBot, a jusante.

## Limites honestos

- Sem credenciais/API keys em spec: o payload vai ao provider do modelo.
- Deletar uma spec **nao** gera evento (`--diff-filter=AMR` exclui `D`):
  a copia no OpenBot pode ficar orfa. Decisao pendente na Fase 2
  (ver `docs/architecture/ARCHITECTURE.md`).
- Schema de spec e trabalho planejado (Fase 2): aditivo, com
  grandfathering das specs atuais.
