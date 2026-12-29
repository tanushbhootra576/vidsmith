<#
  Vidsmith Video skill installer (Windows / PowerShell)
  Copies the vidsmith-video skill into your agent harnesses and the engine to ~/.vidsmith/engine.
  Usage:
    .\install.ps1                 # install everywhere detected
    .\install.ps1 -Target opencode
    .\install.ps1 -Target project # only ./.opencode/skills in the current folder
#>
param(
  [ValidateSet('all', 'opencode', 'claude', 'agents', 'project')]
  [string]$Target = 'all'
)

$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Repo = Split-Path -Parent $Here
$SkillSrc = Join-Path $Here 'vidsmith-video'
$EngineSrc = Join-Path $Repo 'engine'

function Copy-Skill($dest) {
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  Copy-Item -Recurse -Force $SkillSrc (Join-Path $dest 'vidsmith-video')
  Write-Host "  skill -> $dest\vidsmith-video"
}

Write-Host "Installing Vidsmith Video skill..." -ForegroundColor Cyan

if ($Target -eq 'all' -or $Target -eq 'opencode') {
  Copy-Skill "$HOME\.config\opencode\skills"
}
if ($Target -eq 'all' -or $Target -eq 'claude') {
  Copy-Skill "$HOME\.claude\skills"
}
if ($Target -eq 'all' -or $Target -eq 'agents') {
  Copy-Skill "$HOME\.agents\skills"
}
if ($Target -eq 'project') {
  Copy-Skill ".\.opencode\skills"
}

# engine -> ~/.vidsmith/engine (skip node_modules; run npm install there once)
if (Test-Path $EngineSrc) {
  $engineDest = "$HOME\.vidsmith\engine"
  New-Item -ItemType Directory -Force -Path $engineDest | Out-Null
  Copy-Item -Force "$EngineSrc\*.js", "$EngineSrc\*.ps1", "$EngineSrc\package.json" $engineDest
  Write-Host "  engine -> $engineDest"
  if (-not (Test-Path "$engineDest\node_modules")) {
    Write-Host "  Installing engine deps (one time)..."
    Push-Location $engineDest
    npm install | Out-Null
    Write-Host "  Trying Chromium download (falls back to Edge/Chrome if offline)..."
    .\node_modules\.bin\playwright.cmd install chromium 2>$null | Out-Null
    Pop-Location
  }
}

Write-Host ""
Write-Host "Done. In OpenCode / Claude / Antigravity just say:" -ForegroundColor Green
Write-Host "  'Use vidsmith-video: make a 16:9 walkthrough video for my project, Indian male voice'"
Write-Host "The skill will ask clarifications, then run the engine and drop the video into your project."
