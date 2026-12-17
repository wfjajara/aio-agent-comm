# ORCA LOCAL HANDOFF — Finalizar configuração dos 10 agentes AIO

**Data:** 2026-12-16  
**Projeto/frente:** AIO Digital Office / Agent Ecosystem & OpenBot  
**Tipo:** instrução de continuidade para execução local  
**Status desta handoff:** DOCUMENTADO; execução ainda não iniciada por este arquivo.

## Objetivo do teste

Validar o fluxo: GPT prepara uma ordem versionada no GitHub → CEO pede ao Orca/OpenCode que leia o arquivo → Orca usa a CLI local do OpenBot para continuar o trabalho → Orca registra evidências e resultado no mesmo repositório.

**Esta handoff em Markdown não é uma nova spec JSON e não deve disparar uma segunda entrega automática.** Ela aponta para a ordem existente, que é a fonte de verdade.

## Ordem de trabalho existente — NÃO DUPLICAR

Leia a versão atual na branch `main`:

- Spec: [agents/specs/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16.json](../../agents/specs/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16.json)
- Resultado da primeira tentativa bloqueada: [results/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16-9d33a1f2.md](../../results/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16-9d33a1f2.md)
- Contrato de retorno: [docs/operations/return-contract.md](return-contract.md)
- Índice de resultados: [results/STATUS.md](../../results/STATUS.md)

A spec existente identifica os dez agentes AIO pelos IDs, registra aprovação anterior do CEO e delimita as mutações permitidas e proibidas. Leia o JSON integral e valide seu hash/versão contra o HEAD de `main` antes de executar. A tentativa anterior `9d33a1f2` terminou `failed` porque aquela sessão não tinha CLI/API/GUI OpenBot disponível. Não repita essa tentativa como se fosse nova.

## Fontes canônicas que devem ser consultadas

Use os documentos abaixo como contexto documental. Se o Orca não tiver acesso ao Notion, registre a limitação e peça ao CEO/GPT o material necessário; não invente perfis, mandatos, skills ou rotinas.

- [Agent Operating Guide v0.0.6](https://app.notion.com/p/410fd84ad7778106974bcde88ff124f5)
- [AIO_HUB_AGENT_ORGANIZATION_v3.0](https://app.notion.com/p/409fd84ad77781939a3cc3bad4a4138d)
- [AIO-AGENT-REGISTRY-001 — Inventário Documental](https://app.notion.com/p/409fd84ad777814bb88bef6e9231ce3c)
- [ENT-03 — Shared Skills Library](https://app.notion.com/p/425fd84ad777811e92c5d0ff919a17ae)
- [Relatório do canal Orca ↔ OpenBot via CLI local](https://app.notion.com/p/439fd84ad7778196a678e8b7b486d5e2)

## Procedimento obrigatório

1. Atualize a cópia local do repositório com `git fetch` e `git pull --ff-only`. Não descarte alterações locais; se a árvore estiver suja, pare e reporte.
2. Leia a spec JSON acima, `results/STATUS.md`, o resultado anterior `9d33a1f2` e os resultados correlatos citados pela própria spec. Confirme se já existe resultado para a versão atual antes de executar. Não duplique tarefas nem repita pings já entregues.
3. Confirme a CLI local usando o caminho documentado no relatório:
   `C:\Users\WFJA\AppData\Local\Programs\OpenBot\resources\cli\openbot-cli.mjs`
4. Faça primeiro o readback somente leitura:
   `node "C:\Users\WFJA\AppData\Local\Programs\OpenBot\resources\cli\openbot-cli.mjs" list --json`
   Confirme os dez IDs AIO e os quatro Stewards. Não exponha nem copie os arquivos `url`, `token` ou `headers` da pasta de automação.
5. Consulte `--help`/ajuda da CLI e identifique os comandos realmente suportados para leitura e configuração. Não adivinhe endpoints, comandos, nomes de campos ou caminhos de banco de dados. A CLI documentada para `list` e `run` não prova, por si só, que exista operação de edição de perfis, skills ou rotinas.
6. Siga a ordem e os limites definidos na spec: readback dos dez agentes; matriz de gaps; perfis/instruções somente conforme fontes canônicas; atribuição somente de skills existentes e compatíveis; rotinas ausentes somente se a agenda completa provar que não há sobreposição; testes individuais pelo próprio agente e somente com quota gratuita.
7. Antes de cada alteração permitida, crie backup local sanitizado; preserve IDs, histórico, capacidades e permissões atuais. Faça readback depois de cada escrita.
8. Se faltar acesso nativo, fonte canônica, permissão, agenda completa ou quota gratuita, pare somente a etapa afetada e registre o bloqueio exato. Não use API paga, não edite banco local diretamente, não altere credenciais/modelos/MCPs, não reduza capacidades e não declare um agente operacional sem evidência.
9. Registre o resultado pelo contrato existente: arquivos `results/<spec-basename>-<spec_sha8>.json` e `.md`, mais uma nova linha append-only em `results/STATUS.md`. Não edite linhas antigas. Inclua IDs, timestamps, evidências, readbacks, alterações antes/depois e estados separados DOCUMENTADO / CONFIGURADO / TESTADO / VERIFICADO / BLOQUEADO.
10. Faça commit apenas dos artefatos de resultado autorizados. Não altere esta handoff nem a spec existente. Informe ao CEO o commit, o resultado e qualquer bloqueio.

## Prompt pronto para o CEO enviar ao Orca

> Orca/OpenCode: leia integralmente o arquivo `docs/operations/orca-local-handoff-openbot-config-dez-agentes-2026-12-16.md` na branch `main` do repositório `wfjajara/gpt-openbot-bridge`. Depois leia a spec existente `agents/specs/openbot-finalizar-configuracao-dez-agentes-aio-2026-12-16.json` e todas as fontes/resultados que ela referencia. Execute localmente usando a CLI do OpenBot instalada neste computador, respeitando integralmente os limites, aprovações, pré-condições e critérios de aceite da spec. Não crie outra spec, não duplique pings e não use o webhook como substituto da execução local. Faça readback, aplique somente as configurações autorizadas e tecnicamente suportadas, preserve os dez IDs e as capacidades atuais, use apenas skills já existentes e quota gratuita, e registre o resultado no contrato `results/` com atualização append-only de `STATUS.md`. Se algum recurso não estiver disponível ou comprovável, pare essa etapa e registre o bloqueio sem improvisar. Ao final, entregue ao CEO o commit e a matriz de resultados por agente.

## Critério de conclusão do teste de continuidade

O teste de handoff estará **TESTADO** quando o Orca confirmar que leu esta handoff e a spec correta no GitHub, identificar a versão/hash, executar pelo menos o readback local da lista de agentes e registrar um resultado correlacionado no repositório. Isso não significa que toda a configuração dos dez agentes esteja concluída.

A configuração só poderá ser marcada **IMPLEMENTADA / TESTADA / VERIFICADA** por item e por agente, mediante alteração real, teste e readback correspondentes.
