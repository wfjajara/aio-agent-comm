# Release / versionamento — ai-agent-bridge

Status: politica definida em 2026-12-13 (doc apenas; **nenhuma tag criada
neste ciclo**). Complementa o `CHANGELOG.md` (formato Keep a Changelog).

## O que e versionado

| Superficie | Versao | Onde mora |
|---|---|---|
| Pacote (CLI + API interna) | `package.json` version, SemVer | tag git `vX.Y.Z` |
| Contratos de task/result/event | `contract_version`/`result_version` (`"1.0"`) | campo dos documentos JSON; versionados **independentemente** do pacote |

## SemVer aplicado ao projeto (pre-1.0, repo público)

Ate o 1.0, minor = feature nova, patch = correcao/hardening. Mesmo assim, o
projeto se autoimpoe a disciplina de SemVer tambem em 0.x:

- **MAJOR** (0.x: proximo minor grande, ex. `1.0.0`): mudanca incompativel de
  contrato (campo removido/renomeado, semantica de estado/evento alterada,
  exit code do CLI removido/alterado), ou remocao de executor/comando.
- **MINOR**: feature retrocompativel — comando CLI novo, executor novo,
  campo de policy/contrato **opcional** novo (ex.: `maxAuthAgeMs`,
  `approved_capabilities`), transicao de estado aditiva, tipo de evento novo.
- **PATCH**: correcao de bug, hardening sem mudanca de superficie, fix de
  docs/CI. Docs-only nao exige bump por si so.

Contratos: adicao compativel pode subir o minor do contrato (`1.0` → `1.1`)
somente quando o release a expuser; mudanca incompativel exige major do
contrato (`2.0`) com janela de migracao declarada no CHANGELOG (validador
aceitando o major anterior por pelo menos um minor do pacote). Campo
deprecado continua aceito por pelo menos um minor antes de qualquer remocao;
remocao sempre e major.

## Cadencia e checklist de release

Sem cadencia temporal fixa enquanto pre-1.0: release quando o
`[Unreleased]` acumula mudanca significativa, ou sob demanda. Checklist
(obrigatorio, nesta ordem):

1. Mover a secao `[Unreleased]` do `CHANGELOG.md` para `[X.Y.Z] - YYYY-MM-DD`
   completa (Added/Changed/Fixed/Removed), deixando um `[Unreleased]` vazio.
2. Bump de versao: `npm version <x.y.z> --no-git-tag-version` (atualiza
   `package.json` + lockfile sem tag automatica; a tag e manual, apos o gate).
3. Gates locais verdes no commit do release: `npm run check` (sintaxe) e
   `npm run verify` (ALL OK). CI remota so conta como gate quando um run
   **executado** e citado (billing da conta bloqueou jobs em 2026-12; ver
   backlog) — nunca reportar "CI verde" sem run.
4. Tag anotada `vX.Y.Z` no commit verificado; push de branch+tag somente
   pelo agente com autoridade de push (`@devops`), nunca ad-hoc.
5. GitHub Release com as notas da secao do CHANGELOG (quando o remoto
   estiver desbloqueado).

## Estado atual (2026-12-13)

- Nenhuma tag existe; pacote em `0.1.0` (CHANGELOG datado 2026-12-11).
- `[Unreleased]` acumula: hardening (store lock, reconcile, auth expiry),
  EOL guard, ADR-0001/0002, correcoes derivadas do E2E real (stdin do
  spawner, texto de erro de timeout, cap de verificacao 120s), cancelamento
  cross-process (+ CLI `cancel`) e gate de sintaxe `npm run check`.
- Proximo release candidato: **0.2.0** (features retrocompativeis), gated
  por verify ALL OK no commit da tag. Criacao da tag fica para decisao
  explicita de release — esta politica nao a autoriza sozinha.
- Marco de 1.0 (gate futuro, nao agora): E2E com geracao real verificada
  em provider financiado + adapter Orca implementado ou formalmente
  adiado por ADR nova.
