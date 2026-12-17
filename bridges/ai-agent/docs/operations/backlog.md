# Backlog / pendências — ai-agent-bridge

Status: **atualizado** (inventário 2026-12-12, correções aplicadas no mesmo ciclo). 

## Corrigido nesta rodada
- [x] **Store lock**: lock advisory por task (`.locks/<id>.lock`, stale timeout) em save/append para reduzir race de escrita concorrente. (`src/store/store.js`, teste `tests/hardening.test.js`)
- [x] **RUNNING órfão / reconcile**: `TaskService.reconcile()` + comando CLI `reconcile [--older-than-ms N]` marca RUNNING órfão como `UNKNOWN` com evento `task.reconciled` e resultado persistido (sem retry). (`src/services/taskService.js`, `src/cli/bridge.js`)
- [x] **Expiração de autorização**: política suporta `maxAuthAgeMs` (opt-in, default `null` = compatível); quando configurado, nega autorização expirada/futura. (`src/policy/policy.js`, `src/cli/bridge.js`)
- [x] **Contrato de evento**: adicionado `task.reconciled` a `EVENT_TYPES`. (`src/contracts/result.js`)
- [x] **Bin global-link (verificação)**: `npm link --dry-run` OK; `node src/cli/bridge.js --help` OK; shebang presente. Instalação global real não executada para não poluir ambiente.
- [x] **Higiene/estrutura**: docs taxonomy, env baseline, CI, verify script, .env.example alinhado, mojibake corrigido (confirmado em bytes + guard no verify em 2026-12-12 — a alegação anterior não se sustentava nas docs em PT).

## Produto / runtime (pendente — requer decisão/escopo)
- [~] **E2E real OpenCode executado (autorizado 2026-12-13; 5 tasks single-shot, detalhe em IMPLEMENTATION-STATUS)**: cadeia provada ao vivo até o provider (verificação fail-closed barrando pré-modelo em 2 tentativas sem custo de geração; sessões reais persistidas nas 2 últimas), mas geração bem-sucedida **não** verificada — Anthropic (400 credit balance) e DeepSeek (402 insufficient balance) sem saldo. Correções derivadas: stdin do filho ignorado, texto de erro de timeout, cap de verificação 30s→120s. Pendente: financiar um provider (ou confirmar rota Copilot/OpenCode plan) e rodar **uma** task nova. Binário `opencode v2.5.1` (installed; probes originais de enforcement foram na v2.4.5).
- [~] **Orca adapter**: contrato definido em `docs/architecture/ADR-0002-orca-adapter-contract.md` (proposto; 1 task = max 1 worker via `worker-start`, idempotencia por `--retry-request bridge:<taskId>`, v1 somente-leitura por falta de enforcement verificavel de capability). Implementacao gated pela checklist de verificacao da ADR (receipt/`--retry-request`/timeout/estados formato de modelo) — nenhum codigo ainda.
- [x] **Cancelamento cross-process**: flag persistente `cancel/<taskId>.json` (atomico, audit record) + poll de 250ms no processo executor; `cancel` pre-execucao e terminal com resultado/evento; CLI `cancel <taskId>`; transicoes `CREATED/AUTHORIZED -> CANCELLED`. Testes em `tests/cancel.test.js` (incl. aborto via segunda instancia de service sobre o mesmo store).
- [ ] **Escopo de capability**: além de filesystem read/read_write (ex.: rede, comandos específicos) — requer modelagem de threat model.

## Qualidade / operação (pendente)
- [ ] **CI no GitHub (BLOQUEADO por billing)**: workflow criado, mas 4/4 runs falharam com jobs *not started* — anotação verbatim (run `48973316843`): "The job was not started because recent account payments have failed or your spending limit needs to be increased." Gate válido atual = `npm run verify` local; não reportar "CI verde" até o billing destravar.
- [x] **Lint/format/typecheck (avaliado)**: gate de sintaxe zero-dep `npm run check` (`node --check` em src/tests/scripts, `scripts/check-syntax.mjs` + smoke test). `tsc --checkJs` adiado de proposito: adicionaria devDependency `typescript` ao projeto deliberadamente zero-deps; revisitar se o codigo crescer anotacoes JSDoc.
- [~] **Política de release/versionamento**: definida em `docs/operations/release-policy.md` (SemVer pre-1.0 autoimposto, contratos versionados separados, checklist com gates `check`+`verify`, tag anotada + push so pelo devops). Nenhuma tag criada neste ciclo; proximo release candidato 0.2.0 gated por verify no commit da tag — criar a tag e decisao explicita futura.

## Registrado 2026-12-13 (revisao de arquitetura)

- **A2 (medio, decisao)** Fronteira de relay cross-bridge: `ARCHITECTURE.md` lista webhooks/relay como extensao futura, enquanto `gpt-openbot-bridge` ja implementa esse transporte (HMAC) com semantica de retry conflitante (503 retry x2 vs single-shot never-retry daqui). Registrar ADR curto avaliando o transporte HMAC como futuro adapter Runner/relay, resolvendo o conflito de retry. Sem merge de codigo agora.
- **A4 (baixa)** Renormalizacao EOL: 14 dos 46 arquivos proprios com CRLF apesar do `.gitattributes` (`* text=auto eol=lf`); status limpo esconde o drift. Um commit dedicado `chore: renormalize EOL` + verify, separado de mudancas funcionais.

## Baseline
- 2026-12-12: 63/63 testes passando (`npm test`), `node scripts/verify.mjs` OK, Node v26.13.1, Windows 10.
- Correções aplicadas sem mudança de contrato de produto (backward compatible).

## Daily inspection 2026-12-12 (repo-maintainer)
- Inspected: branch main sync 0/0, working tree clean, no stash/conflicts, .env untracked, last commit 2d7f49b.
- Classification: no CRITICA/ALTA findings. Structure P0/P1/P2 present (docs taxonomy, env baseline, CI, verify).
- Pending (unchanged at that date; superseded below): E2E real OpenCode (requires quota/CEO approval), Orca adapter, cross-process cancel (done 2026-12-13, see Continuacao), CI first green remote run confirmation.
- Validation: see daily report in aio-setup-playbook reports/daily/2026-12-12.md.

## Revisao manual multi-lente 2026-12-12
- Inventario/auditoria/revisao completos em `docs/reports/REVIEW-2026-12-12-INVENTORY-AUDIT.md` (historico: documento depois movido ao vault privado em `e6051c2`, nao versionado aqui — ver `docs/reports/README.md`). Classificacao corrigida: sem CRITICA; ALTA = mojibake nas docs PT (corrigido nesta rodada + guard no verify) e CI bloqueado por billing (externo).
- Corrigido: baseline 63/63, docs de list/reconcile/task.reconciled, .env nao-carregado documentado, .gitignore credenciais, CI hardening, dependabot.yml, CODEOWNERS/SECURITY.md, .gitattributes linguist-generated, bin +x, core-config Windows.
- Pendente: billing GitHub (CEO/conta), vendor vulneravel via dependabot/upgrade, E2E real OpenCode (cota), Orca adapter, release/tag cadence, perna Node 26 na matriz, split do opencodeRunner.

## Registro 2026-12-13 (onda estate - manutencao)

- [x] **Secret scanning + push protection + Dependabot security updates habilitados** no GitHub (security_and_analysis = enabled nos tres) e Dependabot alerts ativados - ver padrao em aio-setup-playbook/aiox/repo-structure-standard.md (secao seguranca de repositorio).
- [x] **PRs draft obsoletos de 2026-11-27 fechados como superseded** quando aplicavel (conteudo ja incorporado em main); nenhum merge forcado.
- [x] **Correcoes seguras desta onda** aplicadas e verificadas localmente (verify ALL OK onde existe).

## Continuacao 2026-12-13 (A4 resolvido; A2 via ADR)

- [x] **A4 EOL renormalizado**: `git add --renormalize` nos arquivos proprios nao stageou nada (index ja LF em tudo); o drift era so no working tree (12 arquivos proprios w/crlf + `.gitignore` w/mixed, invisiveis no `git status` porque o Git normaliza na comparacao). Working tree convertido para LF (bytes identicos ao index: `git diff` vazio), confirmado por `git ls-files --eol` (own = tudo `w/lf`) e guard `own files LF-only` em `scripts/verify.mjs` contra recorrencia. Vendor `.aiox-core/**` e `*.ps1` (eol=crlf por atributo) fora de escopo.
- [x] **A2 ADR relay HMAC registrado** (proposto, sem merge de codigo): `docs/architecture/ADR-0001-hmac-relay-transport.md` resolve o conflito 503-retry (irmao) x single-shot (aqui) por separacao de camadas — retry confinado a entrega idempotente por deliveryId numa porta de egress separada; execucao segue single-shot. Implementacao futura condicionada a dedupe no receptor, vetor HMAC exato e runbook de sincronizacao de segredo (divergencia OpenBot x Actions secret registrada no irmao).
- [x] **E2E real OpenCode (autorizado)**: 5 tasks single-shot; cadeia provada ate o provider (fail-closed pre-modelo em 2, sessoes reais em 2), geracao nao verificada por saldo Anthropic/DeepSeek — detalhe completo em IMPLEMENTATION-STATUS. Fixes derivados commitados (stdin do spawner, erro de timeout, cap de verificacao 120s).
- [x] **Orca adapter (contrato)**: ADR-0002 proposto (worker supervisionado, replay idempotente, v1 read-only); implementacao gated pela checklist da ADR.
- [x] **Cancelamento cross-process**: flag persistente + poll 250ms + CLI `cancel` (secao Produto acima).
- [x] **Gate de sintaxe zero-dep**: `npm run check` (node --check); tsc adiado com justificativa (secao Qualidade acima).
- [~] **Release policy**: `docs/operations/release-policy.md` definida; nenhuma tag criada (decisao futura explicita).
- [x] **Manutencao residua (2026-12-13, executor)**: README alinhado (CLI `cancel`, `npm run check`, link release-policy), `verification.md` com comando `check`, IMPLEMENTATION-STATUS sem claims stale (71/71, auth expiry implementado), CI ganha step explicito `npm run check` antes do verify. Gates locais reexecutados apos as correcoes.

## Registro 2026-12-13 (manutencao completa — prompt aiox-prompt-manutencao-completa)

Relatorio completo: `docs/reports/2026-12-13-manutencao-completa.md`. Revisao multiagente (arquitetura, QA/dev, seguranca, produto/estrutura), 0 CRITICA/P0.

- [x] **Seguranca (codigo)**: child env allowlist (`src/runners/opencodeRunner.js` `buildChildEnv`); deny `.env` para `grep` no envelope+policies+probes; redaction centralizada na persistencia com padroes ampliados (JWT/AKIA/AIza/xoxb/private-key/atribuicao/URL-password, `src/runners/runner.js`, `src/services/taskService.js`); revalidacao de policy no `execute()` (expiry/allowlist atuais); guard option-injection agent/model/session; cap `max_output_bytes` 10 MiB no contrato+runner. Testes: `tests/security-hardening.test.js`.
- [x] **QA (codigo)**: `reconcile --older-than-ms` invalido → exit 2 (sem default 0 silencioso); `reconcile({now})` usa `now` p/ idade e `updated_at` invalido e skip; CLI `cancel --reason` persiste a razao. Testes em `tests/hardening.test.js`/`tests/cli.test.js`.
- [x] **Qualidade/estrutura**: `verify.mjs` chama check-syntax explicitamente + guards estate (reports/README excecao, links do indice, `.env` nao rastreado, ADR ids unicos, U+FFFD; plant-test FAIL confirmado); `check-syntax.mjs` recusa pass vacuo; `docs/README.md` no template 7 secoes; CI com step `npm run check`; `.gitignore` ampliado; doc drift corrigido (spawn≠execFile, `.locks`, ≤, expiry fora do futuro); PRs vendor #12–#15 fechados sem merge (escopo Dependabot).
- [ ] **P1 sonda binario real (grep inconclusivo)**: probe `verifyEffectivePermissions` contra `opencode v2.5.1` em 2026-12-13 retornou fail-closed com TODAS as probes `allow` (envelope nao carregado), identico com env completo e em workspace limpo — nao e regressao da allowlist. Empirico de grep `.env` segue inconclusivo (testes cobrem avaliacao de regras, nao o binario). Investigar carregamento de config no 2.5.1 antes de qualquer E2E com geracao.
- [ ] **Decisao do owner — visibilidade/PVR**: repo e PUBLICO (API `visibility: public`), `SECURITY.md` ja alinhado p/ a realidade, mas Private Vulnerability Reporting segue desabilitado; decidir tornar privado ou habilitar PVR. Relacionado: `docs/reports/REVIEW-2026-12-12-...` permanece alcancavel no historico publico (`863c673`, sem padrao de segredo detectado); aceitar ou reescrever historico e decisao do owner (nunca silenciosa).
- [ ] **Decisao do owner — postura GitHub**: `secret_scanning_non_provider_patterns` e `validity_checks` desabilitados, code-scanning nao configurado, sem branch protection/rulesets (API 2026-12-13). Habilitacao = ajuste de settings pelo owner/devops.
- [ ] **P2 design (test-first, nao executado)**: races stale-object cross-process em cancel/execute/reconcile e lock owner-blind (token-verify no release) — requer transacao por task ou re-read sob lock + teste de corrida; runner que ignora AbortSignal pode pendurar `execute()` (contrato ou abandon-race).
- [ ] **P2 estrutural registrado**: migrar ADRs p/ `docs/decisions/` + indice (hoje em `docs/architecture/`, indice no `docs/README.md`); split do `opencodeRunner.js` (477 linhas) antes do adapter Orca (ADR-0002); formato do backlog p/ padrao estate (Estado atual no topo) em rodada dedicada preservando historico.
