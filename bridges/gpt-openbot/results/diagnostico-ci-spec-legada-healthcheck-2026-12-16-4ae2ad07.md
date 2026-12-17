# Diagnóstico CI — spec legada healthcheck runtime-readback

Spec: `agents/specs/diagnostico-ci-spec-legada-healthcheck-2026-12-16.json` @ `4ae2ad07`
Executor: Orca / OpenCode bridge executor (producer `orca-opencode`, claim em
`results/claims/diagnostico-ci-spec-legada-healthcheck-2026-12-16-4ae2ad07.json`)
Classificação: **read-only** — nenhum arquivo diagnosticado foi alterado.

## Resultado

Causa raiz **confirmada**: o workflow roda `node scripts/verify.mjs` a cada
push disparado por path coberto, e o verify re-parseia **todas** as specs de
`agents/specs/` (sem escopo por diff). A spec histórica
`aio-openbot-healthcheck-runtime-readback-2026-12-16.json` (`acc0be73`, já
executada com result+claim `done`) não tem `status`/`version`/`purpose` e não
está no `legacySpecGaps` — logo reprova em exatamente esses 3 campos em toda
execução, em qualquer head novo que dispare o workflow.

Reprodução local (2026-12-16T03:44Z): `node scripts/verify.mjs` → exit 1,
**3 FAILs** (só os da legada) e **55/55 testes passando**. Nuance: pushes só de
`results/**` não disparam o workflow (fora dos `paths`); a repetição é por
run disparado — runs recentes `49707470968`, `49708252357`, `49710240686`,
`49710664620`, `49710740545` todos `failure` em heads distintos.

## Resumo

- **Workflow** (`.github/workflows/test-openbot-bridge.yml:5-22,58-59`):
  push/PR em `scripts/**`, `test/**`, `agents/specs/**`, `docs/**` etc. roda o
  verify integral.
- **Guard** (`scripts/verify.mjs:104-203`): exige `status` sempre e
  `id`/`version`/`purpose`/`created_at` para specs novas; gaps históricos são
  allowlisted **por arquivo+campo** como WARN (`legacySpecGaps`, :115-135).
  A entrada da legada runtime-readback está ausente.
- **Legada** (`agents/specs/aio-openbot-healthcheck-runtime-readback-2026-12-16.json`):
  ausentes `status`, `version`, `purpose` (chaves confirmadas por leitura);
  presentes e válidos `id`, `created_at: 2026-12-16`,
  `execution_target: OPENBOT_DIRECT`. O `objective` (linha 12) cobre o sentido
  de um eventual `purpose`, mas o campo não existe. Arquivo: 6547 bytes,
  sha256 `1ab6cd0ee814a109da4dd506d9d9c23868284e1b555c5c4741224bd2cbfbba2d`.
  Já executada: único commit `acc0be7`, result `done` indexado no STATUS e
  claim `done` (producer `gpt-spec-watch`).

Por que revalida a cada run: `verify.mjs:110-114,141` lê o diretório inteiro
sem consultar changed-files nem STATUS/claims. A legada permanece no diretório
histórico e sem allowlist → mesmo FAIL determinístico a cada workflow.

## Evidências

| Evidência | Valor |
|---|---|
| verify local | exit 1; 3 FAILs, todos na legada; 55 pass / 0 fail testes |
| Run citado na spec | `49707438473` failure, head `fa80156c` |
| Runs recentes | 5 runs, heads distintos, todos failure (ver JSON) |
| Precedente no guard | `verify.mjs:118-120,185-186`: editar legada muda o sha e re-enfileira execução — por isso outras legadas foram allowlisted, não editadas |
| Corte por data existente | `verify.mjs:195-201` usa `created_at >= 2026-12-15` para `execution_target` |

## Opções por risco e recomendação

1. **Allowlist mínimo (recomendada, risco baixo)** — adicionar em
   `legacySpecGaps` apenas
   `"aio-openbot-healthcheck-runtime-readback-2026-12-16.json": ["status", "version", "purpose"]`
   com comentário datado, no padrão das entradas vizinhas. Preserva a legada
   byte a byte (result/claim `acc0be73` intactos), não afrouxa specs novas.
   Dívida conhecida: a lista cresce por histórica — aceitável e já é o padrão.
2. **Escopo histórico no guard (risco médio)** — exigir metadados completos só
   de specs ativas/novas (critério por data/status) mantendo parse+tipos para
   todas. Mais principiado, mas muda semântica e exige regressão dedicada.
3. **Adicionar metadados à legada (risco alto, não recomendado)** — o conteúdo
   seria inferível (`purpose`≈`objective`, `version=1`), mas **não é neutro**:
   muda o `spec_sha`, o par (path, sha8) volta a ficar pendente no STATUS e a
   tarefa já executada seria re-enfileirada/duplicada, quebrando a correlação
   com result/claim `acc0be73`. `status` é ainda ambíguo (`requested` reabriria
   tarefa concluída; `done` inventaria estado não registrado; sem enum, :108).
4. **Excluir/mover a legada da varredura (risco alto)** — quebra caminhos
   referenciados e apaga artefato histórico executado da localização canônica.

**Recomendação:** opção 1, em spec/commit de correção separado com aprovação
própria (já há na fila `corrigir-allowlist-spec-legada-runtime-readback-2026-12-16@67c4c737`
com esse escopo exato — não executada neste run: 1 spec por run, a mais antiga).
Critérios de teste da correção: `node scripts/verify.mjs` ALL OK (legada vira
WARN), `npm test` verde, teste negativo provando que spec nova sem
`status`/`version`/`purpose` continua FAIL (fixture isolada, pois o verify é
script top-level não importável), e GitHub Actions verde no head da correção.

## Pendencias

- Correção de CI **não aplicada** (fora do escopo read-only): allowlist da
  opção 1 aguarda a spec de correção separada já enfileirada.
- Nenhum arquivo/configuração modificado além deste par de relatório, do claim
  desta spec e da linha append-only no STATUS.
- Nenhuma página do Notion nomeada na spec; nada foi anexado.
