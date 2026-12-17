# Resultado — openbot-identificar-mecanismo-nativo-turno-agente-e-validar-dispatch-2026-12-15

## Resultado
done (diagnóstico conclusivo; teste sintético não executado nesta run — ver Pendências)

## Resumo
Mecanismo nativo de turno próprio existe no OpenBot instalado (0.89.0) como API interna entre agentes — `openbot.list_agents` + `openbot.send_message` (assíncrona) — e não como CLI/endpoint local da ponte. Não há diff de configuração de dispatcher no ajuste anterior: o commit correspondente tocou somente `results/`. O teste sintético ficou preparado, mas não foi disparado nesta execução agendada porque a resposta só chega em turno posterior e não há API síncrona que devolva run/turn ID na chamada.

## Evidências
- Componentes: `OpenBot.exe` FileVersion 0.89.0 (`C:/Users/WFJA/AppData/Local/Programs/OpenBot/OpenBot.exe`, processos ativos); ponte `gpt-openbot-bridge` 0.1.0, Node >=24.
- Mecanismo verificado localmente: schema de `openbot.send_message` lido nesta sessão ("Queue an asynchronous message…", `expectsReply=true` devolve o resultado "in a later turn"); `openbot.list_agents` executado: AG-21 `agent-86cc7020…` working desde 2026-12-15T14:16:05Z, AG-04 `agent-e6fbad16…` ready. Status na listagem distingue agente cadastrado de agente executável.
- Sem CLI local de turno: `scripts/dispatch-claim.mjs` usa `opencode run` em clone executor e declara que specs `OPENBOT_DIRECT` nunca são reivindicadas localmente; `scripts/openbot-webhook.mjs`/`notify-openbot.mjs` apenas entregam `agent.spec.updated` assinado à rotina `gpt-spec-hook` do AG-21 (ACK/validação, não execução); `watch-bridge.mjs` é somente leitura/notificação; `package.json` não tem comando de turno.
- Diff/readback do ajuste anterior: commit `0a86421` (spec `c2d58f17`) alterou só 5 arquivos em `results/`; `git diff origin/main -- scripts/` vazio nos dois clones; último toque em `dispatch-claim.mjs` é `d2949a8e` (05:24-04:00), anterior à spec. Nenhum backup de configuração de dispatcher localizado na janela 08:30–10:00 local — rollback: nada versionado para reverter.
- Claim: `results/claims/openbot-identificar-…-d7220461.json` criado via `claim-spec.mjs` antes da execução.

## Pendências
- Teste sintético: enviar um único ping não destrutivo via `openbot.send_message` ao AG-04 (`agent-e6fbad16-922b-4efa-b4be-99aae729da6a`, ready) a partir de sessão interativa, capturar message ID e run/turn ID no reply do turno seguinte, e registrar em nova versão desta spec (bump gera novo par em STATUS). Nenhuma credencial, endpoint público ou permissão nova é necessária para essa via.
- Se o CEO preferir iniciador que não seja o AG-21, o próprio chat principal executa o mesmo `send_message`; o mecanismo e o agente alvo são os mesmos.
