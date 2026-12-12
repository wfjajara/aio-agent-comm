# REVIEW-2026-12-12 — Inventario, auditoria multi-lente e revisao (gpt-openbot-bridge)

> Relatorio formal da rodada de 2026-12-12 (CEO: todos os repos passam pelo
> processo completo; pendencias autorizadas). Evidencia ponto-no-tempo:
> nao reescrever. Plano de arquitetura vivo: `../architecture/ARCHITECTURE.md`.
> Pendencias vivas: `../operations/backlog.md`.

## 1. Inventario

| Item | Evidencia |
|---|---|
| Versionados | 1.536 arquivos; produto proprio ≈ 15 (`scripts/openbot-webhook.mjs` 86l, workflow spec 109l, teste 104l, workflow teste 30l, 6 specs, 6 results); `.aiox-core` 1.191 + dirs de agentes ≈ 98% |
| Produto | Webhook assinado repo→OpenBot (`gpt-spec-hook`); runtime zero deps (so stdlib Node) |
| Testes | 1 arquivo, **10 testes** (8 blocos + 2 subtestes 200/202), `node --test`, fetch/sleep/now injetados |
| Git | `main` unico default, 0/0 no inicio; repo PRIVATE; PRs #1/#2 mergeados historicamente |
| Branches remotas | 18 heads: `feat/event-driven-…-2026-12-07` **merged** (PR #1); `fix/event-driven-…-2026-12-07` **nao mergeada** (3 commits, molde de extracao com politica inferior); 15 `dependabot/*` nao mergeadas |
| CI | 2 workflows proprios; test: 5 runs, 5 falhas, **0 em main, 0 sucessos**; spec: falhas pre-resiliencia; jobs recentes *not started* por billing |
| Segredos | `.env` local ignorado/nao versionado; historico limpo; 2 vars reais do produto so em Actions secrets; secrets DROPBOX_*/NOTION_* ociosos neste repo (so nomes conferidos) |
| Deps/vulns | Raiz sem manifesto (agora criado, 0 deps); `.aiox-core` 3 (1H/2M); health-dashboard 14 (1C dev-scope); Dependabot alerts abertos: 64 |

## 2. Auditoria (3 lentes independentes, read-only)

1. **Codigo/arquitetura** — sem CRITICA; transporte limpo/testado. ALTA:
   replay manual e no-op/git-error (caminho de recuperacao nao funciona);
   orquestracao so no heredoc YAML sem teste (falsa confianca de CI);
   sem schema de spec (validacao = sintaxe JSON; drift real nas 6 specs);
   dedupe so dentro da run (replay duplica). MEDIA: runtime sem pin local
   (24 CI x ambiente runner x v26 local), sem gate local, fixture no path
   de producao, dois canais (webhook x polling externo) com so um
   documentado, fetch sem timeout/retry de rede, `results/` sem convencao
   de conteudo nem produtor no repo.
2. **Git/CI/deps** — CRITICA externa: billing bloqueia todo Actions
   (anotacao verbatim run 11/12; protection 403 no plano free/privado).
   ALTA: trigger de teste nunca em `main`; 15 PRs Dependabot abertos e
   sobrepostos (#15x#16 glob, #6x#18 react-router) sem config; `.gitignore`
   sem `.env.<ambiente>`/`.npmrc`/credenciais (provado via check-ignore);
   sender inline com o mesmo bug de dispatch na branch orfa.
3. **Estrutura/docs** — encoding dos docs proprios limpo em bytes (o `�` em
   terminais e artefato de codepage, nao mojibake); P0/P1 majoritariamente
   ausente (sem docs index, verification/env/aiox-runtime, CHANGELOG,
   LICENSE, editorconfig/nvmrc, verify); backlog com alegacao falsa de
   branch mergeada; `.env.example` generico sem as 2 vars do produto.

## 3. Sugestoes de arquitetura da equipe (resumo)

Opcoes completas e plano em fases em `../architecture/ARCHITECTURE.md`:
**A (adotada)** workflow-como-produto + extrair orquestracao testavel para
`scripts/`; **B** servico standalone (so com gatilho objetivo futuro);
**C** so padronizar (insuficiente). Fase 0 aplicada nesta rodada; Fases 1
(extracao com caracterizacao) e 2 (schema de spec) ficam planejadas e
test-guarded no backlog — nao sao pendencia esquecida, sao a proxima onda
deliberada, porque mexer na orquestracao sem testes de caracterizacao
trocararia um bug conhecido por risco desconhecido.

## 4. Revisao — correcoes aplicadas nesta rodada (autorizadas pelo CEO)

| Sev. | Achado | Correcao |
|---|---|---|
| ALTA | Replay manual quebrado (`before=""`) | `!before \|\| /^0+$/` trata vazio como "todas as specs" |
| ALTA | Sem gate local / runtime sem pin | `.nvmrc`=24, `setup-node` com `node-version-file` nos 2 workflows, `package.json` minimo, `scripts/verify.mjs` (testes fazem parte do gate) |
| ALTA | `.env.example` generico sem vars do produto | Anotado: vars do bridge no topo (Actions secrets); generico rotulado tooling |
| ALTA | `.gitignore` latente | `.env.*` (+`!.env.example`), credenciais, `openbot-failed-events.json`, `coverage/` |
| MEDIA | Test workflow nunca em `main` | Triggers: push `main`/`feat/**`/`phase-a/**` com paths do bridge + `workflow_dispatch` + concurrency; roda `verify.mjs` |
| MEDIA | Fetch pendura ate timeout do job | `AbortSignal.timeout(10000)` por tentativa (lib intocada no mais) |
| MEDIA | P0/P1 ausente | docs index + operations (verification/env/aiox-runtime), architecture, specs/results READMEs, CHANGELOG, LICENSE proprietaria, `.editorconfig`, `.gitattributes` (linguist-generated, sem renormalizacao nesta onda) |
| MEDIA | Docs superprometem/omitem | README reescrito (parse+64KiB, sem schema; dois canais; layout; gate), CONTRIBUTING sem "lint" inexistente |
| BAIXA | Backlog com claim falsa de branch | Corrigido: `fix/…` NAO mergeada (molde da Fase 1); `feat/…` merged deletada com SHA registrado (abaixo) |
| Config | Flags legadas Docker/CodeRabbit | `core-config.yaml`: ambas `false` p/ este Windows (CEO) |

Separado: `npm audit fix` nao-breaking no health-dashboard (lockfile-only) —
ver commit proprio. Nao tocado: logica de transporte alem do timeout,
vendor L1/L2 (exceto 2 flags L3), PRs Dependabot (triagem no backlog),
branch `fix/…` (salvage da Fase 1), secrets ociosos (decisao no backlog).

## 5. Evidencia

- `npm run verify` → **ALL OK** (estrutura, guard de encoding, parse das
  6 specs, `.env` nao rastreado, 10/10 testes com resumo visivel).
- YAML dos 2 workflows + `dependabot.yml` parseado OK.
- `git check-ignore`: `.env.production`, `credentials.json`, `id_rsa`,
  `.npmrc`, `openbot-failed-events.json` ignorados; `.env.example` rastreado.
- CI remota: **nao executada** — billing (jobs not started). Gate valido =
  local. Nao afirmar "CI verde".
- Branch remota merged deletada: `feat/event-driven-openbot-communication-2026-12-07`
  @ `1371ba7` (merge PR #1 `a113a83`; recriavel do SHA).
- Rotina diaria formalizada no playbook (commit proprio) + registro Notion
  `AIO All-Repos Sync`.

## 6. Pendencias (backlog vivo)

- **Externo/CEO:** billing GitHub (destrava CI + protection); plano do repo;
  triagem Dependabot #3,#5–#8,#10–#19 (descartar sobrepostos #15 ou #16,
  #6 ou #18; majors tar8/glob14 so com CI verde); rotacionar/remover
  secrets DROPBOX_*/NOTION_* nao usados aqui; owners de `results/` (quem
  escreve, com que identidade) e estado real da rotina OpenBot
  (pausada x polling ativo) a confirmar para o README definitivo.
- **Arquitetura (Fases 1–2 da Opcao A):** extrair sender com testes de
  caracterizacao (usando a branch `fix/…` como molde, nao merge);
  schema de spec aditivo + mover `exemplo.json` de fixture; decidir spec
  deletada e `deliveryId` content-addressed apos confirmar dedupe alheio.
- **Higiene:** renormalizacao EOL standalone; pin de actions por SHA;
  retencao de artefato; decisao de vendor (manter ~1,5k arquivos x slim).
