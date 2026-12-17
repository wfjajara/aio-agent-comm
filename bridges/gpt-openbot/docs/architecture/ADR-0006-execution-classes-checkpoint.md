# ADR-0006 — Classes de execucao separadas; manutencao com checkpoint

Status: Aceito — 2026-12-15

## Contexto

Trabalhos de naturezas distintas — shell de rotina (1–5 min), execucao
de spec pelo dispatcher, manutencao diaria mutante em varios repos —
dividiam o mesmo regime de retry/quota. Se a quota caia no meio do
ciclo de manutencao, o proximo run repetia o que ja fora feito.

## Decisao

1. Classe shell (sem LLM): watcher da ponte, dispatcher claim,
   prompt inbox, painel ops (horario), auditoria de processos
   (semanal). Sem retry alem do proximo tick.
2. Classe LLM limitada: executor do dispatcher — uma spec por vez,
   somente `results/` (par + STATUS via helper + claim), modelo free
   padronizado (ADR-0005), maximo 5 tentativas por sha com backoff
   (quota 60 min / lock 15 min / generico 30 min). Executa sempre num
   clone dedicado (`gpt-openbot-bridge-executor`), nunca na working
   tree compartilhada.
3. Classe LLM mutante: manutencao diaria de repos — grava checkpoint
   por repositorio em `~/.aiox/maintenance-checkpoint.json` ao terminar
   cada repo (status, HEAD, horario) e pula repos ja concluidos hoje
   com o mesmo HEAD. Interrupcao por quota retoma de onde parou.

## Consequencias

- Cada classe tem orcamento de falha proporcional ao risco.
- Manutencao interrompida nao repete trabalho nem perde o rastro.
