# Verification — gpt-openbot-bridge

## Comandos

```bash
npm test                    # testes unitarios (node --test test/, isolados)
npm run verify              # gate completo: estrutura + specs JSON + testes
node scripts/verify.mjs     # equivalente direto
```

## O que o verify cobre

- Arquivos obrigatorios do padrao P1 existem.
- Docs vivas sem mojibake de acento perdido (`?` literal — classe de defeito
  vista em repos irmaos em 2026-12-12).
- Toda spec em `agents/specs/*.json` parseia como JSON (sintaxe apenas).
- `.env` nao rastreado pelo git.
- `node --test test/` passa (fetch/sleep/now injetados; sem rede, sem quota).

## O que o verify NAO cobre

- Execucao real do webhook contra o OpenBot (consome a rotina/modelo externo).
- A orquestracao dentro de `.github/workflows/openbot-spec.yml` (heredoc
  inline, fora do alcance dos testes ate a Fase 1 extrair o sender).
- Schema semantico das specs (campos obrigatorios) — validacao atual e so
  sintaxe JSON + limite de 64 KiB do envelope serializado.
- Lado OpenBot (rotina `gpt-spec-hook`, polling externo, gravacao de
  `results/`) — produtor externo, nao observavel deste repo.
- CI remota: bloqueada por billing da conta GitHub (jobs not started).
  Gate valido hoje e o local; nao reportar "CI verde" sem run executada.

## Baseline registrada

- 2026-12-12: 10/10 testes passando (8 blocos + 2 subtestes), Node v26.13.1
  local (dev), Windows 10. Runtime oficial pinado: Node 24 (`.nvmrc` + CI).
- Suites proprias antes desta rodada rodavam so via workflow de teste
  (triggers estreitos, nunca em `main`) — ver backlog.
