# Canal 3 — Claude Code local → OpenBot

**Status: APROVADO — Opção A (reuso do Canal 0). Funcional desde 2026-12-17.**
O runbook do transporte está na seção "OpenBot Local Channel" do `CLAUDE.md`
global do CEO; a matriz `CHANNELS.md` registra o Canal 3 como funcional.
**Data:** 2026-12-17 · **Autor:** sessão Devin/Orca (aiox-master).

## Contexto

O CEO usa múltiplas ferramentas de IA. Hoje a matriz (`CHANNELS.md`) cobre
Orca/OpenCode e GPT web. **Claude Code** já roda neste PC (regras `.claude/`,
`CLAUDE.md` e agents AIOX presentes nos repos da frota), mas não tem canal
declarado para falar com o OpenBot.

## Insight arquitetural

O **Canal 0 (CLI local) não é exclusivo do Orca**. O transporte é
`openbot-cli.mjs` + credenciais em `%APPDATA%\OpenBot\automation\` — qualquer
processo local consegue invocá-lo. Claude Code nesta máquina **já poderia**
executar `node openbot-cli.mjs run <agente> "<msg>" --wait` hoje, sem código
novo.

Portanto o Canal 3 se divide em duas perguntas distintas:

1. **Transporte** — resolvido por reutilizar o Canal 0 (custo zero).
2. **Auditoria/contrato** — o Canal 0 não escreve em `results/`; se o CEO
   exigir rastreabilidade de execuções Claude→OpenBot, é preciso um adaptador
   ou um canal dedicado (ver opções).

## Opções

### Opção A — Reusar o Canal 0 como "canal local genérico" (recomendado p/ MVP)

- Renomear conceitualmente o Canal 0 para "CLI local → OpenBot" (Orca, Claude
  Code, Devin, Codex — qualquer agente local).
- Claude Code documenta no seu `CLAUDE.md`/rules o mesmo runbook do Canal 0.
- Prós: zero código, zero custo, funciona hoje.
- Contras: sem auditoria em `results/`; quota free compartilhada entre todos
  os clientes locais; sem identidade de remetente no lado OpenBot.

### Opção B — Adaptador Claude → contrato v1

- Um script local que Claude Code invoca e que escreve o par
  `results/<id>-<sha>.{json,md}` + linha em `STATUS.md` no repo dono do canal.
- Exige decidir o repo dono (provável `gpt-openbot-bridge` ou repo novo) e
  definir o schema de spec para origem `claude-code`.
- Prós: auditável, mesmo padrão dos Canais 1 e 2.
- Contras: código novo, mais um contrato para manter.

### Opção C — Canal dedicado completo (spec GitHub → webhook)

- Claude.ai/web → spec em repo → webhook → rotina OpenBot (espelho do Canal 1).
- Só faz sentido se o CEO usar **Claude.ai web** (não Claude Code local).
- Contras: infraestrutura nova; provavelmente desnecessária se o uso real é
  Claude Code no PC.

## Recomendação

**Opção A agora**, com gatilho para evoluir a B se/quando o CEO exigir
auditoria das execuções originadas no Claude Code. Opção C fica para o
cenário "Claude web", que é outro produto.

## Decisões do CEO (2026-12-17)

1. ✅ Alvo = Claude Code local (não Claude.ai web).
2. ✅ Sem exigência de auditoria formal — Opção A aceita; se execuções
   Claude→OpenBot virarem rotina auditável, reabrir a Opção B.
3. ✅ Canal 0 renomeado para "CLI local genérico" na matriz.

## Não-escopo

- Nenhum segredo, token ou credencial é criado ou documentado aqui.
- Nenhuma rotina/agente OpenBot é criado ou alterado por este documento.
