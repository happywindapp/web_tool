$ErrorActionPreference = 'Stop'
Write-Warning 'Use scripts/sync-claude-skills.ps1 for future updates.'
& (Join-Path $PSScriptRoot 'sync-claude-skills.ps1') -MigrateJunction
