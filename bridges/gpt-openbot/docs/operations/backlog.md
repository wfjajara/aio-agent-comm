# Backlog operacional - gpt-openbot-bridge

Documento vivo de pendencias (padrao P1 do `aio-setup-playbook/aiox/repo-structure-standard.md`).
Criado pelo ciclo diario `repo-maintainer` em 2026-12-12 (correcao documental segura, sem mudanca de produto).

## Daily inspection 2026-12-12 (repo-maintainer)

- Inspected: branch `main` sync 0/0, working tree clean, sem stash/conflitos, `.env` nao rastreado, ultimo commit `d808496`. Workflows proprios presentes (`openbot-spec.yml`, `test-openbot-bridge.yml`) e pasta `test/` existente.
- **MEDIA - estrutura P0/P1 ausente**: sem `docs/README.md`, `docs/operations/*` (alem deste arquivo), `CHANGELOG.md`, `LICENSE`, `.editorconfig`, `.nvmrc`, `scripts/verify.*` (gate local unico). Estruturacao em onda propria, com aprovacao do CEO; nao duplicar os workflows existentes.
- **ALTA (externa, herdada)**: alertas Dependabot em snapshot vendorizado `.aiox-core/health-dashboard` (64 no default branch segundo o GitHub no push deste ciclo) — tratar via upgrade do snapshot/bind validado, nao por edicao manual sem teste.
- **BAIXA**: branches remotas `feat/event-driven-*`/`fix/event-driven-*` ainda presentes no remoto; limpeza exige aprovacao explicita por branch. (Correcao 2026-12-12: so `feat/…` esta mergeada; `fix/…` nao — ver secao Revisao abaixo.)

## Pendente

- [x] **MEDIA** Onda de estruturacao P0/P1 adaptada (CEO autorizou 2026-12-12): docs index/operations/architecture, CHANGELOG, LICENSE, .editorconfig/.nvmrc/.gitattributes, `scripts/verify.mjs`, `package.json` minimo. Reaproveitados `test/` e workflows existentes.
- [x] **BAIXA** Branch remota merged `feat/event-driven-openbot-communication-2026-12-07` (@1371ba7, PR #1) deletada em 2026-12-12 com SHA registrado (recriavel). Correcao ao registro anterior: `fix/event-driven-webhook-hardening-2026-12-07` **nao** esta mergeada (3 commits unicos, base pre-PR#1) — molde da Fase 1 da arquitetura, nao deletar sem salvage.

## Revisao manual multi-lente 2026-12-12 (raio-x)

- Inventario/auditoria/revisao completos em `docs/reports/REVIEW-2026-12-12-INVENTORY-AUDIT.md`; plano de arquitetura (Opcoes A/B/C, fases) em `docs/architecture/ARCHITECTURE.md`.
- Corrigido: replay `workflow_dispatch` quebrado (before vazio), timeout 10s por tentativa no fetch, triggers do workflow de teste incluindo `main`, gate local `npm run verify` (10/10), Node pinado 24 nos dois workflows, `.env.example` anotado (vars reais = Actions secrets), `.gitignore` de credenciais, `dependabot.yml` agrupado, `core-config.yaml` Windows, README honesto (sem schema; dois canais webhook x polling externo).
- **ALTA (externa):** billing GitHub — test workflow 5/5 failure, 0 runs em `main`, jobs not started; protection 403 no plano. Gate valido = local.
- [x] **Arquitetura Fase 1 (concluida 2026-12-13):** orquestracao extraida do heredoc para `scripts/notify-openbot.mjs` (core recebe env/IO por parametro — criterio G4 atendido; politica 429 fail-fast e best-effort/artifact da main preservadas) + testes de caracterizacao em `test/notify-openbot.test.mjs`. Molde `fix/event-driven-webhook-hardening-2026-12-07` usado apenas como referencia de formato (nao mergeado).
- [x] **Arquitetura Fase 2 (concluida 2026-12-13):** contrato aditivo de spec no gate `verify.mjs` (roda em PR via test workflow): `status` sempre obrigatorio; `id`/`version`/`purpose`/`created_at|createdAt` obrigatorios em specs novas (gaps legados allowlisted = WARN); `exemplo.json` movido para `test/fixtures/`. Decisoes: delecao nao emite evento (ausencia resolvida pelo polling; historico no STATUS) e `deliveryId` segue run-scoped ate confirmar dedupe/TTL no receptor — detalhes em `docs/architecture/ARCHITECTURE.md`.
- [x] **Dependabot (triagem concluida 2026-12-13):** config reduzida a raiz (`npm` + `github-actions`, limite de 3 PRs abertos) em `.github/dependabot.yml`; `.aiox-core/` (copia congelada AIOX 5.4.1) fora de escopo — atualizacoes so via sync do framework. PRs de github-actions (#20-#22) mergeados; duplicados/vendor (#13-#19, #23-#30) fechados; ultimo remanescente #31 (tar 8.0.2 em `/.aiox-core`) fechado por escopo. Zero PRs abertos. Alertas do snapshot vendor permanecem no painel de seguranca ate o proximo sync do framework (sem edicao manual — ver item ALTA herdada acima).
- [x] **Decisoes CEO resolvidas (autorizacao "autorizado a resolver", 2026-12-13):** estado real da rotina OpenBot = polling `gpt-spec-watch` ativa e quem escreve `results/` (ver linhas acima); secrets ociosos `DROPBOX_*` (4) e `NOTION_*` (2) **removidos** do GitHub Actions (zero referencias em workflows/scripts; restam apenas `OPENBOT_WEBHOOK_URL`/`OPENBOT_WEBHOOK_SECRET`) — recriar apenas quando a migracao Stewards (Box/Dropbox/Drive/Notion) para o Orca for executada; canal de reporte no `SECURITY.md` = GitHub Private Vulnerability Reporting (habilitado, `enabled:true`) + SLA de melhor esforco (confirmacao 7d, triagem inicial 14d).
- [x] **Higiene (concluida):** renormalizacao EOL (ver G5 abaixo); pin de actions por SHA; retencao de artefato 7d; cobertura de vetor HMAC exato e erro de rede nos testes (hardening Fase 2).

## Finalizacao ponte GPT-OpenBot 2026-12-13 (lado repo)

- [x] **Contrato de retorno v1** (`docs/operations/return-contract.md`): schema `gpt-openbot-bridge/result@1`, par JSON+resumo `.md`, indice append-only `results/STATUS.md` semeado com os 6 results legados (2026-12-01).
- [x] **Protocolos de consumo**: `docs/operations/gpt-loop.md` (GPT gratuito le/escreve via GitHub publico, sem API) e `docs/operations/orca-commander.md` (Orca como comandante local); guards no gate local (`results/*.json` parseiam + indexados no STATUS; campos/enum do result@1).
- [x] **Watcher no Orca**: automacao do bot `repo-maintainer` "Bridge watcher (gpt-openbot-bridge)" (`7434cffc-21d8-4ace-a1dd-319d77c97e07`), horaria/read-only — compara specs x STATUS e avisa pendencias/falhas no chat do bot.
- [x] **Correcao billing**: o GitHub Actions voltou a executar (test workflow verde em `main` em 2026-12-13); registros de 2026-12-12 que diziam "jobs not started" estao superados (README/verification/CONTRIBUTING/CHANGELOG atualizados; reports datados preservados como evidencia).
- [x] **UI do OpenBot (watch reativada 2026-12-13):** instrucao da `gpt-spec-watch` substituida pelo apendice do contrato de retorno e rotina ativada (`active=1` no banco local, 2026-12-13T17:45:06Z), a pedido do CEO. `gpt-spec-hook` segue `active=1`.
- [x] **GitHub Secrets:** `OPENBOT_WEBHOOK_URL` corrigido em 2026-12-13T17:47:59Z (copiado da rotina `gpt-spec-hook`; host `signal.openbot.run`, 75 chars). `OPENBOT_WEBHOOK_SECRET` sincronizado em 2026-12-13T20:44:13Z apos rotacao da rotina as 20:25:40Z (a UI nao revela/copia o valor; transferencia local sem exibicao). Entregas aceitas com HTTP 202: replay dispatch `49161531162` (9/9 na 1a tentativa) e push da homologacao run `49162097526` (1a tentativa); receipts `started` e runs da hook `succeeded`. Diagnostico e evidencias em `docs/operations/homologation-2026-12-13.md`.
- [x] **E2E via polling + webhook (2026-12-13):** `diagnostico-loop-2026-12-13` done em 17:50:29Z (commit `4b82d7c`) e `confirmar-comunicacao-openbot-2026-12-13` done em 18:05:00Z (commit `0434045`) — result@1 (`.json`+`.md`) + linha no `results/STATUS.md` commitados pelo produtor. A spec `homologacao-webhook-2026-12-13` fechou o ciclo completo em 2026-12-13T20:52:00Z (commit `2227746`): webhook HTTP 202 + ack da hook `succeeded` + polling result@1/`done`. `corrigir-secret-webhook-openbot-2026-12-13` retornou `failed` seguro no AG-21 (sem acesso ao valor no ambiente dele), superado pela correcao manual autorizada e verificada.
- **Nota fixture (resolvida na Fase 2, 2026-12-13):** `exemplo.json` movido para `test/fixtures/`; nao esta mais em `agents/specs/`, nao dispara entrega e nao entra no criterio de pendencia.

## Registrado 2026-12-13 (revisao de arquitetura)

- **G4 (baixa, decisao)** Criterio de reuso na extracao Fase 1 do heredoc (`openbot-spec.yml`): o sender extraido (`scripts/notify-openbot.mjs`, ja planejado) deve receber env como parametro, sem ler `process.env` GitHub — mantem reusavel pela decisao de relay cross-bridge registrada no `ai-agent-bridge`. **Atendido** na Fase 1 (2026-12-13): `main(env, deps)` injeta IO; o core nao le `process.env`.
- [x] **G5 (baixa, resolvido 2026-12-13)** Renormalizacao EOL: auditoria `git ls-files --eol` mostra os 1568 blobs do indice ja em LF (`i/lf`) e `git add --renormalize .` sem staged — nenhum commit de blob necessario. Os 8 arquivos proprios restantes com CRLF apenas na arvore de trabalho (`.github/CODEOWNERS`, `CONTRIBUTING.md`, `SECURITY.md` e 5 specs legados em `agents/specs/`) foram convertidos CRLF->LF em nivel de bytes (diff de conteudo vazio apos refresh). Vendor `.aiox-core/`/`.agents/` intocado (`*.ps1`/`*.cmd` com CRLF intencional via atributo). Impacto em assinatura segue nulo (corpo re-stringificado do JSON parseado).

## Estado atual

- 2026-12-13: gate local `scripts/verify.mjs` existe (`npm run verify`); ver secao "Finalizacao ponte GPT-OpenBot 2026-12-13" acima. A linha "verify inexistente" abaixo e historica (2026-12-12).

## Baseline (historica, 2026-12-12)

- 2026-12-12: inspecao somente-leitura + este backlog. Suites proprias rodam via workflow `test-openbot-bridge.yml`; gate local `verify` inexistente (finding MEDIA). Nenhuma logica de produto alterada. (Superado pela estruturacao do mesmo dia — ver Estado atual.)

## Registro 2026-12-13 (onda estate - manutencao)

- [x] **Secret scanning + push protection + Dependabot security updates habilitados** no GitHub (security_and_analysis = enabled nos tres) e Dependabot alerts ativados - ver padrao em aio-setup-playbook/aiox/repo-structure-standard.md (secao seguranca de repositorio).
- [x] **PRs draft obsoletos de 2026-11-27 fechados como superseded** quando aplicavel (conteudo ja incorporado em main); nenhum merge forcado.
- [x] **Correcoes seguras desta onda** aplicadas e verificadas localmente (verify ALL OK onde existe).

## Otimização de latência A+B (autorizado pelo CEO em 2026-12-14)

- [x] **Vigia local (Opção B):** `scripts/watch-bridge.mjs` + `npm run watch:bridge`; agendado no Orca a cada minuto; estado local ignorado (`.bridge-watch-state.json`); log append-only `bridge-watch-notifications.md` no Dropbox operacional. Primeira execução real semeou 18 results + 1 pendente (AG-05); segunda execução `new=0` (idempotente).
- [x] **Notificação imediata preparada (Opção A):** workflow `notify-result.yml` posta no secret `BRIDGE_NOTIFY_WEBHOOK_URL` a cada push em `results/`; sem secret, warning e saída limpa. Ativação = configurá-lo uma vez (Telegram/Discord/Slack) — não bloqueia o loop.
- [ ] **Intervalo do polling `gpt-spec-watch`:** spec aprovada `ajustar-interval-gpt-spec-watch-2026-12-14` pede o menor intervalo permitido (alvo 60 s), preservando instrução e demais rotinas; aguardar retorno com readback (antes/depois/active) no `results/`.
- [x] **AG-05 (resolvido 2026-12-14):** spec `criar-ag05-enterprise-ecosystem-architect-2026-12-14` executada `done` pelo produtor OpenBot — par em `results/` (`criar-ag05-...-1cdfea63.{json,md}`) + linha 24 do STATUS (2026-12-14T01:05:00Z).
- **Opção C (API direta) adiada** por decisão do CEO até haver saldo na API; assinatura ChatGPT não substitui a API para este loop (web não tem disparo/background).


## Executor aguardando no Orca + ping Telegram (2026-12-14)

- [x] **Executor Orca (guardrails):** automacao `Bridge executor (gpt-openbot-bridge)` a cada 10 min substitui o vigia horario read-only (5 min causou overlap que matou turnos antes do commit em 2026-12-14; 1 spec/run + regra de resgate de result interrompido); read-only executa na hora, mutante aguarda 15 min (OpenBot primeiro) e sem `approved_by_ceo` vira `rejected_needs_approval`; anti-corrida via recheck do STATUS em origin/main. Doc: `docs/operations/orca-executor.md`.
- [x] **STATUS.md normalizado (UTF-8):** linhas UTF-16LE do produtor anterior (1342 bytes \0) convertidas e linha colada separada; appends futuros sempre UTF-8 sem BOM (regra no doc do executor).
- [x] **Canal Telegram pronto no workflow:** `notify-result.yml` envia via bot quando `TELEGRAM_BOT_TOKEN`+`TELEGRAM_CHAT_ID` existem (fallback webhook generico mantido); script seguro `scripts/setup-telegram-notify.ps1`.
- [ ] **Ativacao Telegram (passo unico do CEO):** criar bot no @BotFather, enviar "oi" para ele e rodar `.\scripts\setup-telegram-notify.ps1`. Ate la o workflow sai limpo sem ping (STATUS segue fonte da verdade).

## Opção C implementada, aguardando ativação (2026-12-14)

- [x] **Camada API no repo:** `scripts/openai-bridge.mjs` (Responses API, zero-dep, `store:false`, teto de saída, timeout) integrado ao vigia: 1 chamada por resultado novo; sem chave, `429 credit_balance_exhausted`/insufficient_quota ou qualquer falha → `API_FALLBACK` no log e loop GitHub intacto. Testes unitários do fallback em `test/openai-bridge.test.mjs` (sem rede).
- [~] **Ativação via navegador (2026-12-14):** navegador pareado reconectou no perfil oficial; criada chave DEDICADA `gpt-openbot-bridge` (Restricted: Model capabilities=Request; hard spend limit US$ 5/mês na chave; sem expiração) e gravada só no `.env` local (ignorado) via clipboard, sem o valor transitar pelo chat/commits. `npm run api:ping` OK (`gpt-6-luna`, out=17) e `api:summarize-latest` OK (in=691/out=133) mesmo com o Billing exibindo −US$ 0,01 (allowance free-tier respondendo). **Pendente do owner:** adicionar método de pagamento + créditos pré-pagos na tela de Billing (auto-recharge desligado); sem saldo, a camada cai para o fallback GitHub sozinha. Também pendente na UI do OpenBot: intervalo do `gpt-spec-watch` segue 3 min (readback da spec de ajuste: campo só via GUI local; mínimo declarado 60 s).
- Estimativa (medida no uso real, tabela oficial consultada em 2026-12-14): rodada típica 4k in/0,8k out ≈ US$ 0,0008 (`gpt-6-luna`) a US$ 0,0066 (`gpt-5.4-mini`); US$ 5 pré-pagos ≈ centenas a milhares de rodadas conforme o modelo.

## Revisao pos-implementacao ADR-0001..0007 (S5/S6, 2026-12-15)

### S5 — Decisao sobre os 9 pares `failed` (retentativa so com novo sha; par/STATUS nunca reescritos)

| Par | Classe | Decisao |
| --- | --- | --- |
| `corrigir-secret-webhook-openbot-2026-12-13@77241759` | Bloqueio manual: divergencia de secreto HMAC exige UI (GitHub/OpenBot) | SEM retentativa automatica; owner sincroniza o segredo e abre spec nova se precisar revalidar |
| `validar-ag06-readback-testes-sinteticos-2026-12-14@1b64bee3` | Achado entregue: AG-06 ausente do roster (18 instancias) | ENCERRADO como informacao; nova spec somente se AG-06/AG-05 forem criados |
| `analise-individual-alertas-dependabot-aio-digital-office-2026-12-14@f34fa180` | Bloqueio de credencial (403 ao ler Dependabot alerts no outro repo) | SEM retentativa ate o token usado pelo produtor ter escopo de leitura de alertas naquele repo; a analise read-only pode entao ser reemitida |
| `fase2-especializar-atribuir-agentes-openbot-2026-12-15@5d536f13` | Parcial/bloqueado no OpenBot, evidencia entregue (10/10 readback aditivo) | SEM retentativa local; continuacao e execucao OpenBot-side |
| `fase2b-corrigir-ag21-skills-rotinas-testes-openbot-2026-12-15@163e7ee0` | Parcial/bloqueado no OpenBot, evidencia entregue | SEM retentativa local; continuacao e execucao OpenBot-side |
| `validacao-funcional-individual-dez-agentes-aio-2026-12-15@91c373ad` | Executor errado: AG-21 recusou spec destinada ao Orca Bridge executor | **RETENTATIVA v2** (este ciclo): bump p/ `version: 2` + `execution_target: ORCA_LOCAL` (novo sha via dispatcher local; segue read-only) |
| `distribuir-rotinas-diarias-dez-agentes-sem-sobreposicao-2026-12-15@7a991804` | Executor errado (idem), porem MUTANTE (criar rotinas no scheduler OpenBot) | AGUARDANDO confirmacao do owner sobre executar mutacao via executor local; NAO bumpado neste ciclo |
| `execucao-direta-openbot-auditoria-funcional-dez-agentes-2026-12-15@b7cd06a7` | `OPENBOT_DIRECT` explicito; AG-21 recusou corretamente | SEM retentativa local; execucao somente no runtime/control plane OpenBot |
| `continuidade-criacao-agentes-aio-reconciliacao-e-diretoria-executiva-2026-12-15@618fc576` | `OPENBOT_DIRECT` explicito; AG-21 recusou corretamente | SEM retentativa local; execucao somente no OpenBot |

### S6 — Triagem Dependabot deste repo (2026-12-15)

- Raiz **zero dependencias** (`dependencies`/`devDependencies` nulos): nenhum alerta no codigo executado da ponte.
- Os 30 alertas abertos (22 high + 8 medium; `glob`, `minimatch`, `react-router`, `tar`) estao apenas nos lockfiles do snapshot vendorizado e congelado `.aiox-core/` (`.aiox-core/package-lock.json` e `.aiox-core/scripts/diagnostics/health-dashboard/package-lock.json`).
- `.github/dependabot.yml` ja exclui o vendor propositalmente (atualizacao somente via sync do framework) e mantem raiz npm + github-actions semanais; **nenhum PR aberto** do Dependabot.
- Decisao: NAO rodar `npm audit fix` no snapshot (quebraria a paridade da copia congelada AIOX 5.4.1); alertas permanecem visiveis como divida do proximo sync validado do framework. Reabrir triagem apos cada sync.

### S2/S3/S4/S1 (feitos neste ciclo)

- S2: parsers puros em `scripts/status-lib.mjs` usados por watcher/dispatcher/ops; cobertura em `test/status-lib.test.mjs` (41/41 testes).
- S3: timeout do executor no Windows usa `taskkill /PID <pid> /T /F` (arvore inteira), nao so `child.kill()`.
- S4: `ops-status.mjs` alerta somente em TRANSICAO (exit 2 uma vez; estado em `.bridge-ops-state.json` gitignored; `BRIDGE_OPS_NO_STATE=1` para corridas manuais).
- S1: spec de teste read-only `ORCA_LOCAL` dedicada criada para validacao viva ponta a ponta do dispatcher (claim Git -> sessao executora free -> par results + STATUS no origin); resultado registrado na CHANGELOG/entry do ciclo quando concluir.

## Revisao round-2 (2026-12-15) — erros encontrados e corrigidos

### Resultado vivo do S1 (importante)

- **Claim ledger OK em producao:** claim `eae1381d` criado e pushed pelo dispatcher (`ea26241`), e o ciclo de vida terminou em `abandoned` (`f3b113f`) apos a falha — ADR-0001 validado ponta a ponta ate a sessao executora.
- **Sessao executora FALHOU por timeout sem saida:** 90 min (teto `MAX_RUN_MS`), zero bytes capturados, `outcome=failed:generic`. Sondagens supervisionadas seguintes mostraram que `opencode run` via pipe do Node **bufferiza a saida** ate uma saida graciosa (primeiro chunk so apos kill suave; probes curtos via PowerShell/PTY funcionam em 12–25s). Tarefas agenticas longas no modelo free sao lentas (multiplos turnos de ferramenta) e o `taskkill` direto do teto destruia o buffer — zero evidencia.
- Apos a falha do ping, a automacao avancou sozinha para a validacao v2 (`39d77cdc`, claim `358021d`, attempt 1 desde 2026-12-15T08:04Z) — mesmo risco de timeout; monitorar o tee log.

### Erros corrigidos neste lote

1. **[ALTA] Reset do clone executor podia apagar resultado nao-pushado.** O fallback de divergencia fazia `reset --hard` + `clean results/` quando a arvore estava limpa mas com commits `ahead` (ex.: resultado `done-unpushed`). Agora so reseta com prova de seguranca: 0 commits ahead, sem untracked em `results/`, sujeira toda em `results/`; fora isso, falha visivel para o operador.
2. **[ALTA] Claim `abandoned` bloqueava retentativa para sempre.** `claim-spec` saia com exit 4 para claim abandonado; o dispatcher marcava `claimed-elsewhere` com retry de 30 min sem incrementar attempts — loop infinito sem reexecutar. Agora `abandoned` e lock liberado (re-claim zera `claimed_at`).
3. **[ALTA] Chave de dedupe do ops incluia a idade em minutos.** A string `age=123min` mudava a cada hora e derrotava o dedupe S4 para alertas de pendencia. Chaves agora estaveis via `status-lib.mjs` (`orca-pending:<spec>@<sha8>`, sem valores volateis); formato de estado aceita o legado.
4. **[MEDIA] `--json` do ops nunca persistia estado** (condicao `!asJson`): rodadas JSON re-alertariam para sempre. Persistencia agora ocorre nos dois modos (exceto `BRIDGE_OPS_NO_STATE=1`).
5. **[MEDIA] Spec nao-parseavel virava `ORCA_LOCAL` por default.** Corrompida, uma spec `OPENBOT_DIRECT` seria executada localmente. Agora vai para `queue_blocked` (nunca local), assim como routing legado em texto apontando ao OpenBot sem `execution_target`. `queue_blocked` aparece no sumario/log do dispatcher.
6. **[MEDIA] `commitSec` ausente lia como "antiga"** (elegivel na hora). Sem `%ct`, idade = 0 (espera).
7. **[MEDIA] Dry-run do dispatcher quebrava sem ref `origin/main`** (clone nunca-fetchado): mesmo fallback `HEAD` do watcher.
8. **[MEDIA] Timeout do executor destruia evidencia e saia so com kill duro.** Agora: tee incremental para `.bridge-dispatch-output.log` (gitignored), kill suave primeiro (flush), `taskkill /T` apos 30s de graca; telemetria `bytes/chunks/timedOut` no `lastError`; classe `timeout-no-output` (backoff 60 min). Prompt do executor ganha orcamento de 40 chamadas de ferramenta.
9. **[MEDIA] `-KillIdle` do auditor podia matar o executor esperando LLM** (perfil CPU-idle identico ao de arvore orfa): arvores com cmdline `bridge-dispatch` sao protegidas enquanto houver claim `running` fresco no state local. Typo `AUDIT_OPCODE` corrigido.
10. **[BAIXA] `claim-spec` update sem staged dizia ok sem pushar** (commit local de update com push falhado antes): agora tenta push se `ahead`, senao exit 5. Reset do race so com commit orfao unico (`ahead==1`). `pull --rebase` protegido (exit 5 limpo em conflito).
11. **[BAIXA] `append-status` nao checava duplicado contra origin com ref stale** quando `--spec-sha` era dado (nenhum fetch antes); agora faz fetch best-effort antes da checagem. `--finished-at` entrou no filtro de segredos.
12. **[BAIXA] `lastCheckAt` do dispatcher congelava no inicio do processo** (runs de 90 min pareciam nao checar ha horas); atualizado no save.

### Novas sugestoes (round-3, aguardando autorizacao)

- **R3-1 Heartbeat do executor:** sessao escreve progresso (passo atual) em arquivo local; watchdog usa mtime do heartbeat (com pipe bufferizado, stdout nao serve).
- **R3-2 Teto adaptativo por modo:** `read_only` 45 min / mutante 90 min, em vez de 90 min fixo para tudo.
- **R3-3 Geracao de saida forçada:** avaliar flags do `opencode run` (format/json/logs) ou PTY no Windows para streaming real pelo pipe do Node.
- **R3-4 Lock do dispatcher:** arquivo de lock (create-exclusive) no state para corrida manual×automacao nao disputar o mesmo claim.
- **R3-5 Varredura de claims velhos no ops:** `claimed`/`abandoned` parados >24h viram alerta de transicao (hoje so pares `failed` alertam).
- **R3-6 `verify.mjs` no CI:** workflow roda `npm test`, nao o gate completo; adicionar etapa `node scripts/verify.mjs`.
- **R3-7 Batch de leitura de specs:** `collectPending` ainda faz 1 `git show` por spec (30+ spawns); `git cat-file --batch` elimina o gargalo restante.
- **R3-8 S8/claude-mem:** Bun 1.4.5 existe mas responde `--version` em ~9s sob carga (probe do claude-mem e 5s); re-tentar restart com maquina ociosa ou investigar env do probe.

### Registro datado — revisao estate 2026-12-15 (sessao Orca)

- **result@1 fora do enum:** results `aio-digital-office-resolucao-integral-pendencias-orca-2026-12-15-8d52b0b1` e `openbot-finalizar-runtime-dispatch-multiagente-2026-12-15-c2d58f17` usavam status `completed`; corrigido para `done` nos JSONs (contrato `return-contract.md`). Linhas do `STATUS.md` NAO editadas (append-only): a divergencia historica `completed` (linhas 14-16 e 60-61) fica registrada aqui; produtores devem gravar `done` desde a origem.
- **Spec sem execution_target:** `uaa-sec-06-execucao-integral-orca-2026-12-15.json` allowlisted no `verify.mjs` (edita-la mudaria o SHA e re-enfileiraria a adjudicacao ja concluida `rejected_needs_approval`). Sugestao ao produtor GPT: specs novas sempre com `execution_target` e, quando mutantes, `approved_by_ceo:true`.
- **Scratch removidos:** `find_pending.py`, `current-shas-full.txt`, `status-pairs-full.txt` (nao rastreados, nao referenciados; dados derivados do STATUS.md).
- **Verify completo:** ALL OK apos as correcoes (unico WARN = allowlist acima).

### Registro datado — aplicacao das sugestoes da revisao 2026-12-15 (autorizado CEO)

- **Produtores na origem:** `return-contract.md` passa a exigir `done` na origem (nunca `completed` em `result@1`) e secao propria do produtor de spec (GPT): spec nova sempre com `execution_target`; mutante sempre com `approved_by_ceo: true`. ADR-0001 item 3 alinhado. Apendice da rotina `gpt-spec-watch` atualizado (spec nova sem `execution_target` nao executa: grava `failed` apontando o campo).
- **Sync do clone executor:** novo `scripts/sync-executor-clone.ps1` (fetch + `pull --ff-only` guardado: pula se ha alteracao rastreada ou se o clone esta a frente) agendado a cada 30 min via automacao do OpenCode (dono ADR-0003 do bridge gpt-openbot-bridge).
