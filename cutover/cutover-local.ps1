# Cutover local — aio-agent-comm (rodar DEPOIS dos secrets + webhook no GitHub)
# Executa no PC do CEO. PowerShell. Nenhum segredo e impresso.
#
# Pré-requisito CEO (único passo manual): criar os secrets no repo novo
#   cd C:\Users\WFJA\orca\projects\aio-agent-comm
#   gh secret set OPENBOT_WEBHOOK_URL --repo wfjajara/aio-agent-comm
#   gh secret set OPENBOT_WEBHOOK_SECRET --repo wfjajara/aio-agent-comm
#   gh secret set TELEGRAM_BOT_TOKEN --repo wfjajara/aio-agent-comm   (opcional)
#   gh secret set TELEGRAM_CHAT_ID --repo wfjajara/aio-agent-comm     (opcional)
#   gh secret set BRIDGE_NOTIFY_WEBHOOK_URL --repo wfjajara/aio-agent-comm (opcional)
# e apontar o hook gpt-spec-hook do OpenBot para o webhook do repo novo (mesma URL/secret).

$ErrorActionPreference = "Stop"
$CLI = "C:\Users\WFJA\AppData\Local\Programs\OpenBot\resources\cli\openbot-cli.mjs"
$AG21 = "agent-86cc7020-dba8-4ef1-9dbc-63a094555756"
$NEW_REPO = "https://github.com/wfjajara/aio-agent-comm.git"
$INSTRUCTION = "C:\Users\WFJA\orca\projects\aio-agent-comm\cutover\ag21-gpt-spec-watch-instruction.txt"

Write-Host "== 1/4 Atualizando rotina gpt-spec-watch do AG-21 ==" -ForegroundColor Cyan
Get-Content $INSTRUCTION -Raw | node $CLI routine update $AG21 1d54842a-6054-4596-b871-719a46eeab32 --instruction -

Write-Host "== 2/4 Repontando clone do AG-21 (OpenBot) ==" -ForegroundColor Cyan
$ag21Clone = "C:\Users\WFJA\OpenBot\gpt-openbot-bridge"
if (Test-Path "$ag21Clone\.git") {
  git -C $ag21Clone remote set-url origin $NEW_REPO
  git -C $ag21Clone fetch origin
  git -C $ag21Clone reset --hard origin/main
} else { Write-Host "  clone nao encontrado em $ag21Clone — verificar path usado pelo AG-21" -ForegroundColor Yellow }

Write-Host "== 3/4 Repontando clones auxiliares ==" -ForegroundColor Cyan
foreach ($clone in @("C:\Users\WFJA\OpenBot\bridge-repo", "C:\Users\WFJA\orca\projects\gpt-openbot-bridge-executor")) {
  if (Test-Path "$clone\.git") {
    git -C $clone remote set-url origin $NEW_REPO
    git -C $clone fetch origin
    git -C $clone reset --hard origin/main
    Write-Host "  $clone -> aio-agent-comm"
  }
}

Write-Host "== 4/4 Ponteiro do Canal 2 (ai-agent -> bridges/ai-agent) ==" -ForegroundColor Cyan
Write-Host "  O executor Orca do Canal 2 usa bridges/ai-agent/ dentro do mesmo clone.",
Write-Host "  Ajustar prompts/workspaces Orca que referenciaw 'ai-agent-bridge' para 'aio-agent-comm/bridges/ai-agent'."

Write-Host "`nCutover local concluido. Verificar: proxima spec de teste deve gerar result em" -ForegroundColor Green
Write-Host "  bridges/gpt-openbot/results/ no repo aio-agent-comm."
