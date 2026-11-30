# update-ai-clis.ps1 - update AI CLIs (claude / agy / codex / copilot)
# Usage: pwsh ./scripts/update-ai-clis.ps1 [-DryRun]
# ASCII-only source so Windows PowerShell 5.1 parses without BOM issues.
[CmdletBinding()]
param([switch]$DryRun)

$ErrorActionPreference = 'Continue'

$selfUpdateClis = [ordered]@{
  claude = 'Claude Code'
  agy    = 'Antigravity CLI'
}

$npmClis = [ordered]@{
  codex   = '@openai/codex'
  copilot = '@github/copilot'
}

function Get-CliVersion([string]$cmd) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { return $null }
  try { (& $cmd --version 2>$null | Select-Object -First 1).Trim() } catch { '?' }
}

function Dash($v) { if ([string]::IsNullOrEmpty($v)) { '-' } else { $v } }
function Write-Step([string]$msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Write-Warn2([string]$msg){ Write-Host "    $msg" -ForegroundColor Yellow }

$results = @()

foreach ($cmd in $selfUpdateClis.Keys) {
  Write-Step "$cmd ($($selfUpdateClis[$cmd]))"
  $before = Get-CliVersion $cmd
  if ($null -eq $before) {
    Write-Warn2 'not installed - skipped'
    $results += [pscustomobject]@{ CLI=$cmd; Before='-'; After='-'; Status='skipped' }
    continue
  }
  if ($DryRun) {
    Write-Warn2 "[dry-run] $cmd update (current: $before)"
    $results += [pscustomobject]@{ CLI=$cmd; Before=$before; After=$before; Status='dry-run' }
    continue
  }
  & $cmd update
  if ($LASTEXITCODE -ne 0) {
    Write-Warn2 "$cmd update failed (exit $LASTEXITCODE)"
    $results += [pscustomobject]@{ CLI=$cmd; Before=$before; After=$before; Status='error' }
    continue
  }
  $after = Get-CliVersion $cmd
  $results += [pscustomobject]@{
    CLI=$cmd; Before=$before; After=$after
    Status = if ($after -ne $before) { 'updated' } else { 'up-to-date' }
  }
}

foreach ($cmd in $npmClis.Keys) {
  $pkg = $npmClis[$cmd]
  Write-Step "$cmd ($pkg)"
  $before = Get-CliVersion $cmd
  if ($DryRun) {
    Write-Warn2 "[dry-run] npm install -g $pkg@latest (current: $(Dash $before))"
    $results += [pscustomobject]@{ CLI=$cmd; Before=(Dash $before); After=(Dash $before); Status='dry-run' }
    continue
  }
  & npm install -g "$pkg@latest"
  if ($LASTEXITCODE -ne 0) {
    Write-Warn2 "npm install failed (exit $LASTEXITCODE)"
    $results += [pscustomobject]@{ CLI=$cmd; Before=(Dash $before); After=(Dash $before); Status='error' }
    continue
  }
  $after = Get-CliVersion $cmd
  $results += [pscustomobject]@{
    CLI=$cmd; Before=(Dash $before); After=(Dash $after)
    Status = if ($after -ne $before) { 'updated' } else { 'up-to-date' }
  }
}

Write-Host ''
Write-Step 'Summary'
$results | Format-Table -AutoSize

if ($results.Status -contains 'error') { exit 1 } else { exit 0 }
