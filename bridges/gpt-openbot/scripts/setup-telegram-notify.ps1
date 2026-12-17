<#
.SYNOPSIS
  Ativa o ping de conclusao da ponte no Telegram (secrets TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID).

.DESCRIPTION
  Passo a passo (feito pelo CEO, ~2 min, gratuito):
  1. No Telegram, fale com @BotFather e envie /newbot. Escolha nome e um username terminado em "bot".
     O BotFather responde com um TOKEN (formato 123456789:AA...). Copie o token - NAO cole no chat.
  2. Abra a conversa com o seu bot novo e envie qualquer mensagem (ex.: "oi").
     Isso e necessario para o bot conseguir te responder e para descobrirmos o chat_id.
  3. Rode este script na raiz do repo:  .\scripts\setup-telegram-notify.ps1
     Cole o token quando pedido (a digitacao fica oculta), confirme a solicitacao do script.
  O script valida o bot (getMe), descobre o chat_id (getUpdates), grava os dois secrets no GitHub
  e envia uma mensagem de teste. O token nunca e impresso nem salvo em arquivo.

  A partir dai, todo push em results/ (nova conclusao) dispara o workflow notify-result.yml
  e o seu celular recebe o ping na hora.
#>
param(
  [string]$Repo = "wfjajara/gpt-openbot-bridge"
)

$ErrorActionPreference = "Stop"

Write-Host "== Setup Telegram notify ($Repo) ==" -ForegroundColor Cyan
Write-Host "Cole o token do BotFather (digitacao oculta, nao vai para o chat):"
$secure = Read-Host "Token" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
}
if ([string]::IsNullOrWhiteSpace($token)) { throw "Token vazio - abortando." }

$apiBase = "https://api.telegram.org/bot$token"

# 1) Valida o bot
$me = Invoke-RestMethod -Uri "$apiBase/getMe" -Method Get
if (-not $me.ok) { throw "Token invalido (getMe falhou). Verifique e tente de novo." }
Write-Host "Bot OK: @$($me.result.username) ($($me.result.first_name))"

# 2) Descobre o chat_id a partir das mensagens recentes
$updates = Invoke-RestMethod -Uri "$apiBase/getUpdates" -Method Get
$chatId = $null
foreach ($u in @($updates.result)) {
  if ($u.message.chat.id) { $chatId = $u.message.chat.id; break }
  if ($u.my_chat_member.chat.id) { $chatId = $u.my_chat_member.chat.id; break }
}
if (-not $chatId) {
  throw "Nenhuma conversa encontrada. Abra seu bot no Telegram, envie 'oi' para ele e rode de novo."
}
Write-Host "Chat encontrado: $chatId"

# 3) Grava secrets sem ecoar valores
$token | gh secret set TELEGRAM_BOT_TOKEN --repo $Repo
"$chatId" | gh secret set TELEGRAM_CHAT_ID --repo $Repo
Write-Host "Secrets TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID gravados no GitHub."

# 4) Mensagem de teste
$body = @{ chat_id = "$chatId"; text = "Bridge Telegram ativo. Novos resultados da ponte GPT-OpenBot chegarao aqui." } | ConvertTo-Json
Invoke-RestMethod -Uri "$apiBase/sendMessage" -Method Post -ContentType "application/json" -Body $body | Out-Null
Write-Host "Mensagem de teste enviada. Confira no seu Telegram." -ForegroundColor Green

# 5) Limpa a variavel com o token
$token = $null
