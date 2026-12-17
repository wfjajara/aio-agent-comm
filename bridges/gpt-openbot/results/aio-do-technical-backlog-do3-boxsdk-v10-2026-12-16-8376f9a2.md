# aio-do-technical-backlog-do3-boxsdk-v10-2026-12-16 (8376f9a2)

- Status: **done (parcial/bloqueios registrados)**
- Spec: `agents/specs/aio-do-technical-backlog-do3-boxsdk-v10-2026-12-16.json` @ `8376f9a2`
- Executor: Orca (OpenCode) local executor
- Inicio: 2026-12-16T10:45:00Z
- Fim: 2026-12-16T11:05:00Z

## Resumo

Execucao parcial segura (sem sync real, sem secrets, sem merge). DO3-A/DO3-B: implementado streaming para disco (tempfile + download chunked) para Dropbox/Box/Google Drive e hashing chunked (hash_file_sha256) no sync_documents.py (raiz + .agents), com 4 testes unitarios novos; suite tests/test_sync_documents.py 42/42 OK (38 existentes + 4 novos) via .venv\Scripts\python.exe -m unittest. Commit local no aio-digital-office branch fix/do3-streaming-hash-2026-12-16 c2d4adc (nao mergeado, nao pushado). BOXSDK-V10: BLOQUEADO para migracao neste run (boxsdk 4.23.0 instalado; uso atual minimo JWTAuth/Client/get_download_url; box_sdk_gen nao avaliado em runtime/instalado; sem credenciais Box). Nenhuma alteracao em main, nenhuma integracao externa, nenhum secret lido.

## DO3-A (ALTA) - Stream de arquivos para disco

- **Status:** PARCIAL IMPLEMENTADO + TESTADO (unitario)
- Implementado em `scripts/sync_documents.py` e `.agents/skills/notion-document-sync/scripts/sync_documents.py`:
  - Dropbox: `files_download_to_file` (fallback `files_download`) para arquivo temporario; escrita via `write_file_from_path` (sem carregar `response.content` inteiro no fluxo novo).
  - Box: download HTTP com `stream=True` + `iter_content` para tempfile (fallback compativel); escrita via `write_file_from_path`.
  - Google Drive: binarios via `MediaIoBaseDownload` para arquivo temporario; exports Google (md/csv/txt) permanecem em bytes (pequenos).
  - `write_file_from_path`: hash SHA-256 chunked, preserva aprovacao/candidate e copia atomica para destino aprovado.
- Nao feito: sync real com provedores; teste de integracao end-to-end com SDKs/mocks completos.

## DO3-B (ALTA) - Hashing incremental Dropbox/Notion

- **Status:** PARCIAL IMPLEMENTADO + TESTADO (unitario)
- Implementado: `hash_file_sha256(path, chunk_size=1MB)` e substituicao de leituras integrais (`dest.read_bytes()`) nos checks de cache.
- Cache incremental existente preservado (Dropbox size+server_modified; Box size+modified; GDrive size+modifiedTime; Notion last_edited_time).
- Nao feito: revalidacao com estado persistente real/producao.

## BOXSDK-V10 (MEDIA) - Migracao boxsdk v10

- **Status:** BLOQUEADO (avaliacao tecnica apenas; sem mudanca de pin)
- Evidencia local: `boxsdk==4.23.0` no `.venv`; uso atual minimo (`JWTAuth.from_settings_dictionary`, `Client`, `folder.get_items`, `file.get_download_url`, `jwt_auth.access_token`).
- Bloqueio: sem `box_sdk_gen` instalado/validado e sem credenciais Box/execucao ao vivo; migracao exige mapeamento seguro de auth/download/paginacao.
- Proxima acao segura: branch de avaliacao + instalar `box_sdk_gen` em ambiente de teste + testes mockados de auth/list/download/paginacao antes de tocar pin.

## Testes

- Comando: `.venv\Scripts\python.exe -m unittest discover -s tests -p "test_sync_documents.py"`
- Resultado: `Ran 42 tests in 0.687s` / `OK` (exit 0)
- Cobertura adicionada: 4 testes de helpers (`hash_file_sha256`, `stream_bytes_to_tempfile`, `write_file_from_path` gate/aprovado).

## Repo AIO Digital Office

- Branch: `fix/do3-streaming-hash-2026-12-16`
- Commit: `c2d4adc` (`fix(sync): stream downloads to disk and use chunked sha256 hashing`)
- Arquivos: `scripts/sync_documents.py`, `.agents/skills/notion-document-sync/scripts/sync_documents.py`, `tests/test_sync_documents.py`
- Sem push, sem merge, sem alteracao em `main`.

## Seguranca / limites

- Nenhum sync real executado. Nenhum secret lido. Nenhuma integracao externa. Nenhuma alteracao de permissao/gasto/deploy.
- Nao editado Notion/backlog/documentacao institucional.
