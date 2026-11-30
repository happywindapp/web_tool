[CmdletBinding()]
param([string[]]$ServiceKey)

$ErrorActionPreference = 'Stop'
$hub = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$config = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Join-Path $hub 'template.config.json')))
$services = @($config.services)
if ($ServiceKey) {
  foreach ($key in $ServiceKey) {
    if ($key -cnotin @($services | ForEach-Object { $_.key })) { throw "Unknown service key: $key" }
  }
  $services = @($services | Where-Object { $_.key -cin $ServiceKey })
}
if (-not $services.Count) { throw 'No services selected for drift checking.' }

$failed = @()
foreach ($service in $services) {
  $key = [string]$service.key
  $repo = [string]$service.repo
  try {
    if ([string]::IsNullOrWhiteSpace($repo) -or $repo -match '^[a-z][a-z0-9+.-]*://|^[^/\\]+@[^:]+:') {
      throw "Service repo must be a local checkout path: $repo"
    }
    $target = if ([IO.Path]::IsPathRooted($repo)) { $repo } else { Join-Path $hub $repo }
    & (Join-Path $PSScriptRoot 'sync-service-context.ps1') -TargetRoot $target -ServiceKey $key -Check
  } catch {
    $failed += $key
    Write-Warning "[$key] $($_.Exception.Message)"
  }
}
if ($failed.Count) { throw "Service context check failed: $($failed -join ', ')" }
Write-Host "Service context checks passed ($($services.Count) service(s))."
