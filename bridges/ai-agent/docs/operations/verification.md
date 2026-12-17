# Verification — ai-agent-bridge

## Comandos

```bash
npm test                  # testes unitários (node --test, stdlib, sem deps)
npm run check             # gate de sintaxe zero-dep (node --check sobre JS proprios)
node scripts/verify.mjs   # smoke/estrutura (não consome provider)
npm run verify            # equivalente via package.json
```

## O que o verify cobre
- `node --test` passa.
- Arquivos/dirs obrigatórios existem.
- Arquivos próprios LF-only em disco (`own files LF-only`): o Git normaliza CRLF na comparação, então drift CRLF de editors Windows ficaria invisível no `git status` (incidente A4, 2026-12-13); o guard lê os bytes dos arquivos próprios (`src/tests/scripts/docs` + raiz) e falha se houver CRLF. Vendor e `*.ps1` fora de escopo.
- `node src/cli/bridge.js --help` responde.
- `init` cria policy em diretório temporário (smoke).

## O que o verify NÃO cobre
- Execução real contra OpenCode/provider (consome cota) — ver backlog.
- Concorrência multi-processo do lock do store (a serialização single-process é coberta por `tests/hardening.test.js`).
- Comportamento de instalação global do bin.

## Baseline registrada
- 2026-12-12: 63/63 testes passando, Node v26.13.1 (dev local), Windows 10.
- 2026-12-13: `node scripts/verify.mjs` ALL OK (63/63 testes em 7 arquivos; gate endurecido — required completo incl. SECURITY/CODEOWNERS/dependabot, UTF-8 fatal nos docs vivos), HEAD base `7fa6ac1`.
- 2026-12-13 (continuação A4+A2): verify ALL OK com guard LF recursivo sobre os arquivos próprios e checks do ADR-0001; renormalize de EOL sem diff de conteúdo (index já LF).
- 2026-12-13 (rodada autorizada completa): verify ALL OK com 71/71 testes (cancel cross-process, hardening de runner pos-E2E, smoke do `npm run check`); `npm run check` OK (sintaxe de todos os JS proprios). Campanha E2E real OpenCode: cadeia provada ate o provider; geracao bloqueada por saldo Anthropic/DeepSeek — detalhe em IMPLEMENTATION-STATUS.
- 2026-12-13 (manutencao completa, prompt aiox-prompt-manutencao-completa): verify ALL OK com 81/81 testes (11 arquivos; +10: reconcile now/data invalida, CLI cancel --reason/reconcile flag invalida, security-hardening) e guards novos (reports/excecao, links do indice, .env nao rastreado, ADR duplicado, U+FFFD, check explicito no verify) — plant de U+FFFD confirmado FAIL→restaurado. Probe real contra binario v2.5.1: fail-closed (envelope nao carregado no estado atual da maquina; inconclusivo para grep — ver backlog).
- Matriz CI remota: Node 20/22 × ubuntu/windows (`.nvmrc` = 20); Node 26 local é dev-only até entrar na matriz.
- CI no GitHub bloqueado por billing da conta (jobs nem iniciam — ver backlog); gate válido hoje é o local.

## CI remota

- Histórico (run `48973316843`): "The job was not started because recent
  account payments have failed or your spending limit needs to be increased."
- Não reportar "CI verde" sem run executada citada. Gate válido atual =
  `npm run verify` local.
