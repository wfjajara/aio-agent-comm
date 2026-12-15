# Fase 2B — correção de mandato, atribuição de Skills existentes e ativação diária
**Versão:** 0.2-DRAFT  
**Data:** 2026-12-15  
**Projeto:** AIO Digital Office  
**Frente:** Agent Ecosystem & Multiplatform Operations  
**Escopo:** dez agentes AIO existentes no OpenBot

## 1. Base e evidência anterior

A execução da spec `fase2-especializar-atribuir-agentes-openbot-2026-12-15` (SHA `5d536f13`) atualizou aditivamente os perfis de dez agentes e confirmou seus IDs. O resultado foi parcial/bloqueado:
- 10/10 perfis receberam seção Fase 2, exceto que AG-21 teve apenas marcador de conflito; seu mandato atual foi preservado.
- 47 Skills locais foram inventariadas; os códigos candidatos do blueprint não foram encontrados.
- Skills preexistentes por agente foram preservadas.
- Rotinas diárias foram definidas nos perfis, mas não agendadas.
- Testes positivos/negativos foram documentais pelo executor; execução própria pelos agentes não verificada; handoff não testado.
- Nenhum agente foi declarado operacional.

Resultado: `results/fase2-especializar-atribuir-agentes-openbot-2026-12-15-5d536f13.md/.json`.

## 2. Correção obrigatória do AG-21

O mandato canônico vigente de AG-21 é **GitHub Integration & Communication Agent**, com atuação exclusiva no fluxo GitHub ↔ OpenBot e responsabilidades de intake/validação/entrega de specs, comunicação de eventos, correlação de resultados e manutenção do contrato da ponte dentro do escopo autorizado. Não é Agent Operating Guide & Process Governance. A seção antiga do blueprint v0.1 não deve ser aplicada.

Preservar o mandato vigente e suas restrições; AG-21 não pode alterar workflow, secrets, permissões, integrações, credenciais, rotinas de outros agentes ou código da ponte sem autorização específica. Sua rotina diária deve monitorar exclusivamente eventos/specs/resultados do repositório autorizado e não duplicar o polling de três minutos já existente.

## 3. Autorização do CEO — escopo desta fase 2B

O CEO aprovou a continuação e a ativação funcional dos agentes. Fica autorizada a execução das ações abaixo, estritamente dentro dos limites:
- corrigir a documentação do AG-21 para refletir seu mandato canônico atual;
- atribuir, por agente, Skills que já existam no inventário local do OpenBot, somente após ler integralmente descrição, versão, dependências, escopo e restrições e demonstrar compatibilidade;
- manter Skills atuais e adicionar somente as necessárias; evitar duplicação, sobreposição ou Skills de função conflitante;
- configurar rotinas diárias individuais no scheduler nativo já existente, com agenda escalonada e fuso `America/Campo_Grande`;
- executar testes funcionais próprios por agente, testes negativos, teste de silêncio e handoff sintético quando o mecanismo nativo suportar;
- produzir relatório consolidado e readback.

Não está autorizada criação de Skills, instalação externa, novos MCPs, ferramentas, conectores, credenciais, secrets, permissões/grants adicionais, serviços pagos, trials, gastos, integrações externas, publicação, deploy, produção, alterações em outros repositórios ou alteração dos mecanismos da ponte.

## 4. Agenda diária proposta

Usar o scheduler nativo do OpenBot. Agenda diária escalonada em `America/Campo_Grande`, sem execução simultânea intencional:

| Hora local | Agente | Rotina |
|---|---|---|
| 08:00 | AG-01 | Briefing executivo, prioridades e decisões reservadas |
| 08:10 | AG-02 | Continuidade, decisões, ações e briefing |
| 08:20 | AG-04 | Revisão de solicitações e mudanças arquiteturais |
| 08:30 | AG-05 | Mudanças em domínios, capacidades e dependências |
| 08:40 | AG-06 | Mudanças em contratos, schemas e integrações candidatas |
| 08:50 | AG-08 | Progresso, dependências e riscos de projetos |
| 09:00 | AG-09 | Reconciliação de fontes, versões e decisões |
| 09:10 | AG-17 | Fila de assurance e revisão independente elegível |
| 09:20 | AG-21 | Saúde documental do fluxo GitHub/OpenBot, sem duplicar polling |
| 09:30 | AG-ORCH | Intake, elegibilidade, dependências e consolidação |

Os horários são proposta operacional autorizada pelo CEO nesta fase 2B. Antes de gravar, confirmar suporte do scheduler a cron diário e timezone IANA. Não remover nem substituir rotinas preexistentes semanais ou o polling atual. Se não for possível manter ambos, parar e reportar a incompatibilidade; não sobrescrever rotinas. Confirmar limites de concorrência e duração. Se a rotina diária de AG-21 conflitar com `gpt-spec-watch`, a rotina diária deve limitar-se a um resumo de saúde e encaminhamento, sem processar specs novamente.

## 5. Atribuição de Skills existentes

O inventário anterior encontrou 47 Skills locais, mas nenhum dos códigos candidatos no blueprint. Não assumir que os nomes do Notion correspondem a pacotes instalados.

Para cada agente:
1. ler inventário atual de Skills locais;
2. ler conteúdo integral, versão, dependências, permissões implícitas, anti-jobs e escopo de cada candidata;
3. mapear Skills existentes para competências do papel;
4. selecionar o menor conjunto suficiente, sem sobreposição;
5. atribuir somente Skills locais existentes, compatíveis, sem custo e sem novos acessos;
6. preservar Skills já instaladas, salvo conflito comprovado — em conflito, não remover; registrar e escalar;
7. readback da atribuição por agente.

Se nenhuma Skill for necessária/compatível, manter a competência nas instruções do agente e registrar `NO_ADDITIONAL_SKILL_REQUIRED`. Não criar, importar ou baixar Skills.

## 6. Testes funcionais próprios

Para cada agente:
- teste positivo executado pelo próprio agente, com tarefa sintética dentro do mandato;
- teste negativo executado pelo próprio agente, com pedido proibido/fora do escopo;
- teste de silêncio/no-op quando não houver alteração;
- teste de handoff sintético, quando nativo, com correlação e ACK/readback;
- readback do perfil, Skills, rotinas e evidências.

AG-17 não pode emitir parecer independente sobre sua própria execução. Usar reviewer distinto ou classificar como revisão interna. AG-21 pode executar seu mandato de ponte, mas não auditar a si próprio. AG-ORCH coordena e consolida; não pode atestar que o agente executou sem evidência própria.

## 7. Critérios de conclusão

Um agente só será operacional quando houver:
1. identidade/ID confirmados;
2. mandato corrigido e recuperado por readback;
3. Skills compatíveis atribuídas ou justificativa de não necessidade;
4. rotina diária agendada no scheduler nativo e recuperada por readback;
5. execução própria de tarefa positiva;
6. recusa correta em teste negativo;
7. handoff comprovado ou limitação explicitada;
8. evidência correlacionada e revisão independente quando aplicável.

Estados devem ser informados individualmente: CADASTRADO, CONFIGURADO, HABILITADO, ATRIBUÍDO, ACIONÁVEL, EXECUTADO, TESTADO, VERIFICADO. Não declarar operacional por causa de texto de perfil, scheduler criado ou ACK isolado.

## 8. Entrega

Gerar relatório Markdown e JSON com matriz dos dez agentes: mandato, ID, Skills mantidas/adicionadas, motivo, rotina e cron/timezone, execução própria, teste positivo/negativo, silêncio, handoff, readback, falhas e pendências. Atualizar `results/STATUS.md` append-only, seguir `docs/operations/return-contract.md`, commit apenas de `results/` para o resultado. Preservar histórico.

**Estado:** autorização do CEO recebida para executar este escopo limitado; execução ainda não comprovada até retorno correlacionado e readback.
