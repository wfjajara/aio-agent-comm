# Orca comandante — protocolo local (gratuito)

O Orca (OpenCode + bot `repo-maintainer`) e o operador local da ponte:
le, escreve specs quando o CEO pede, monitora a volta e traduz o resultado
no chat. Tudo via este repo — nenhuma copia manual de conteudo entre
ferramentas. Custo zero de servico novo: usa a maquina e as assinaturas ja
existentes.

## Como o Orca opera a ponte

1. **Ler estado (sem rede dedicada):** clone local em
   `C:\Users\WFJA\orca\projects\gpt-openbot-bridge`; ler
   `results/STATUS.md` e comparar cada `agents/specs/*.json` pelo par
   (spec_path, spec_sha = `git log -1 --format=%H -- <path>`), exceto
   `exemplo.json` nao esta mais neste diretorio (fixture em
   `test/fixtures/` desde a Fase 2; ver contrato).
2. **Criar spec sob comando:** quando o CEO pedir no chat do Orca, redigir
   a spec nos campos de `docs/operations/gpt-loop.md`, commitar e pushar
   em `main`. Spec read-only: ok sob pedido. Spec mutante: so com
   aprovacao explicita do CEO registrada como `"approved_by_ceo": true`.
3. **Monitorar a ida:** `gh run list --workflow openbot-spec.yml` mostra o
   ack do webhook (`gpt-spec-hook`, validacao em ate 6 linhas, nunca
   escreve no repo). HTTP 503 repetido = OpenBot fora do ar na hora.
4. **Monitorar a volta:** `git fetch` no clone ate o commit do produtor
   aparecer (`feat(results): ...`). Ler o `.md` + `.json` novos e
   resumir no chat do Orca, com o status do STATUS.
5. **Nunca:** editar `results/` manualmente (visita de evidencia e do
   produtor), commitar segredo, ou executar spec mutante sem aprovacao.

## Watcher automatico (Orca)

Automacao do bot `repo-maintainer`:
`Bridge watcher (gpt-openbot-bridge)` (`7434cffc-21d8-4ace-a1dd-319d77c97e07`),
cron horario `0 * * * *` America/Sao_Paulo, somente leitura. Compara
specs x STATUS e reporta no chat do bot: pendentes, results da ultima
hora e falhas/rejeitadas. Nao cria spec nem escreve nada.

## Canais e papeis (resumo; detalhe no contrato)

- `gpt-spec-hook` (webhook): ack de validacao, nunca escreve no repo.
- `gpt-spec-watch` (polling 3 min): unico executor/produtor de results.
  Instrucao pronta-a-colar no apendice de
  `docs/operations/return-contract.md`; reativacao e do CEO na UI do OpenBot.
- GPT web: escreve specs via connector e le STATUS/results publicos
  (protocolo em `docs/operations/gpt-loop.md`).

## Pre-condicoes honestas

- OpenBot desktop precisa estar aberto/online para o webhook responder e
  para o polling rodar (rotinas dos Stewards seguem ativas la).
- O agente executor (AG-21) precisa de quota de modelo disponivel: falhas
  por limite free ja ocorreram (2026-12-06/07; Drive em 2026-12-13). Se o
  result vier `failed` por quota, o loop esta configurado — falta modelo.
- Stewards (Box, Dropbox, Google Drive, Notion) **continuam no OpenBot**;
  portar qualquer rotina deles para o Orca e uma fase separada (exige
  connectors/desenho proprios), fora do escopo desta finalizacao.
