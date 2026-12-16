# Sincroniza o clone local do executor (gpt-openbot-bridge-executor) com origin/main.
# Uso agendado (automacao OpenCode, a cada 30 min): fetch + pull --ff-only guardado.
# Guarda: pula sem tocar se houver alteracao rastreada no clone ou se ele estiver
# a frente do origin (nao faz push, nao faz merge, nao descarta nada).
param(
  [string]$ClonePath = "C:\Users\WFJA\orca\projects\gpt-openbot-bridge-executor"
)
$ErrorActionPreference = "Continue"
if (-not (Test-Path (Join-Path $ClonePath ".git"))) {
  Write-Output "clone ausente: $ClonePath"
  exit 1
}
Push-Location $ClonePath
try {
  $dirty = @(git status --porcelain --untracked-files=no)
  if ($dirty.Count -gt 0) {
    Write-Output "skip: clone com alteracoes rastreadas ($($dirty.Count) arquivos)"
    exit 0
  }
  git fetch origin --quiet
  $ab = ((git rev-list --left-right --count HEAD...origin/main) -split "\s+")
  if ($ab.Count -ne 2) {
    Write-Output "skip: nao consegui comparar com origin/main"
    exit 0
  }
  if ($ab[1] -eq "0") {
    Write-Output "em dia: $(git rev-parse --short HEAD)"
    exit 0
  }
  if ($ab[0] -ne "0") {
    Write-Output "skip: clone a frente do origin (ahead=$($ab[0]) behind=$($ab[1]))"
    exit 0
  }
  git pull --ff-only --quiet
  Write-Output "sincronizado: $(git rev-parse --short HEAD) (behind era $($ab[1]))"
}
finally {
  Pop-Location
}
