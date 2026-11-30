[CmdletBinding()]
param(
  [string]$Root,
  [switch]$Check,
  [switch]$MigrateJunction
)
$ErrorActionPreference = 'Stop'
if (-not $Root) { $Root = Join-Path $PSScriptRoot '..' }
$Root = (Resolve-Path -LiteralPath $Root).ProviderPath
. (Join-Path $PSScriptRoot 'workspace-files.ps1')

$files = @{}
foreach ($file in (Get-SharedSkillFiles $Root)) { $files[".claude/skills/$($file.RelativePath)"] = $file.Source }
$claude = Get-WorkspacePath $Root '.claude'
$destination = Join-Path $claude 'skills'
$item = Get-Item -LiteralPath $destination -Force -ErrorAction SilentlyContinue
if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
  $canonical = Get-WorkspacePath $Root '.agents/skills'
  $target = @($item.Target)[0]
  if (-not $target -or -not [IO.Path]::IsPathRooted($target) -or
      [IO.Path]::GetFullPath($target) -ne $canonical -or $Check -or -not $MigrateJunction) {
    throw 'Claude skills must be regular files. For the old link to .agents/skills, run with -MigrateJunction.'
  }
  [IO.Directory]::Delete($destination)
}
Sync-WorkspaceFiles $Root $files '.claude/skills/.shared-skills.json' '^\.claude/skills/[^/]+/.+$' -Check:$Check
Write-Host 'Claude shared skills are in sync.'
