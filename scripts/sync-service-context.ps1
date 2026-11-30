[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$TargetRoot,
  [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]+(?:-[a-z0-9]+)*$')][string]$ServiceKey,
  [string[]]$ContextFile = @(),
  [switch]$NoServiceMemory,
  [switch]$Check
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'workspace-files.ps1')
. (Join-Path $PSScriptRoot 'snapshot-links.ps1')
$hub = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$target = (Resolve-Path -LiteralPath $TargetRoot).ProviderPath
$gitRoot = git -C $target rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0 -or (Resolve-Path -LiteralPath $gitRoot).ProviderPath -ne $target -or $hub -eq $target) {
  throw 'TargetRoot must be the Git root of a separate service repository.'
}

$config = Get-Content -LiteralPath (Join-Path $hub 'template.config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($ServiceKey -cnotin @($config.services | ForEach-Object { $_.key })) { throw "Unknown service key: $ServiceKey" }

$manifest = '.agents/service-context.json'
$manifestPath = Get-WorkspacePath $target $manifest
$state = $null
if (Test-Path -LiteralPath $manifestPath -PathType Leaf) {
  $state = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($manifestPath))
}
$autoServiceMemory = -not $NoServiceMemory
if ($null -ne $state -and -not $PSBoundParameters.ContainsKey('NoServiceMemory') -and $state.PSObject.Properties['autoServiceMemory']) {
  if ($state.autoServiceMemory -isnot [bool]) { throw 'Invalid autoServiceMemory in service manifest.' }
  $autoServiceMemory = $state.autoServiceMemory
}
if (-not $PSBoundParameters.ContainsKey('ContextFile') -and $null -ne $state) {
  if ($state.PSObject.Properties['manualContext']) {
    $ContextFile = @($state.manualContext)
  } else {
    # Older manifests did not distinguish explicit memory from automatic selection.
    $ContextFile = @($state.files | Where-Object {
      $_.path -clike 'ai-context/shared/*' -and $_.path -cnotlike 'ai-context/shared/ai-context/memory/*'
    } | ForEach-Object { $_.path.Substring('ai-context/shared/'.Length) })
  }
}
$manualContext = @($ContextFile | Where-Object { $_ } | Sort-Object -Unique)
if ($autoServiceMemory) {
  $ContextFile = @(@($ContextFile) + @(Get-ServiceMemoryPaths $hub $ServiceKey))
}

$files = @{}
foreach ($file in (Get-SharedSkillFiles $hub)) {
  $files[".agents/skills/$($file.RelativePath)"] = $file.Source
  $files[".claude/skills/$($file.RelativePath)"] = $file.Source
}
$snapshot = @(
  foreach ($relativePath in ($ContextFile | Where-Object { $_ } | Sort-Object -Unique)) {
    if ($relativePath -cnotmatch '^(?:docs/(?:[^/]+/)*[^/]+\.md|ai-context/(?:project-context\.md|memory/[^/]+\.md|working/(?:issues-open|sprint-current)\.md)|server-config\.example\.md)$' -or
        $relativePath -match '(?:^|/)(?:\.[^/]+|server-config\.md|secrets\.[^/]*|[^/]*\.local)(?:/|$)') {
      throw "Context file must be an allowed project doc, working file, config example or shared memory note: $relativePath"
    }
    $source = Get-WorkspacePath $hub $relativePath
    $files["ai-context/shared/$relativePath"] = $source
    [pscustomobject]@{ Path = $relativePath; Hash = Get-WorkspaceFileHash $source }
  }
)
$linkWarnings = @(Get-SnapshotLinkWarnings $snapshot $files)
foreach ($warning in $linkWarnings) { Write-Warning $warning }
if ($Check -and $linkWarnings.Count) { throw 'Snapshot links are missing from the selected context.' }

function Get-ManagedBlockUpdate($RelativePath, $Body) {
  $path = Get-WorkspacePath $target $RelativePath
  $start = '<!-- BEGIN shared:hub -->'
  $end = '<!-- END shared:hub -->'
  $current = if (Test-Path -LiteralPath $path) { [IO.File]::ReadAllText($path) } else { '' }
  $pattern = '(?ms)^' + [regex]::Escape($start) + '\r?\n.*?^' + [regex]::Escape($end) + '(?=\r?$)'
  $starts = [regex]::Matches($current, [regex]::Escape($start)).Count
  $ends = [regex]::Matches($current, [regex]::Escape($end)).Count
  $newline = if ($current.Contains("`r`n")) { "`r`n" } else { "`n" }
  $block = "$start`n$($Body.TrimEnd())`n$end" -replace '\r?\n', $newline
  if ($starts -eq 1 -and $ends -eq 1 -and $current -match $pattern) {
    $updated = [regex]::Replace($current, $pattern, { param($match) $block })
  } elseif (-not $starts -and -not $ends) {
    if ($RelativePath -ceq 'CLAUDE.md' -and $current -match '(?m)^@(?:\./)?AGENTS\.md\s*$') {
      $updated = $current
    } else {
      $prefix = if ($current) { $current.TrimEnd("`r", "`n") + $newline + $newline } else { '' }
      $updated = $prefix + $block + $newline
    }
  } else {
    throw "Malformed shared block in $RelativePath."
  }
  if ($updated -cne $current) { [pscustomobject]@{ Path = $path; Text = $updated } }
}

# Union-merge the hub's Claude deny rules; never drops service-owned keys or rules.
function Get-ClaudeDenyUpdate {
  $deny = @(Get-HubClaudeDenyRules $hub)
  $path = Get-WorkspacePath $target '.claude/settings.json'
  $settings = [pscustomobject]@{}
  if (Test-Path -LiteralPath $path -PathType Leaf) {
    try { $settings = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($path)) }
    catch { throw "Service .claude/settings.json is not valid JSON; add permissions.deny manually: $($deny -join ', ')" }
    if ($settings -isnot [pscustomobject]) { throw 'Service .claude/settings.json must be a JSON object.' }
  }
  if (-not $settings.PSObject.Properties['permissions']) {
    $settings | Add-Member -NotePropertyName permissions -NotePropertyValue ([pscustomobject]@{})
  } elseif ($null -eq $settings.permissions) {
    $settings.permissions = [pscustomobject]@{}
  } elseif ($settings.permissions -isnot [pscustomobject]) {
    throw 'Service .claude/settings.json permissions must be a JSON object.'
  }
  $current = @()
  if ($settings.permissions.PSObject.Properties['deny'] -and $null -ne $settings.permissions.deny) { $current = @($settings.permissions.deny) }
  $missing = @($deny | Where-Object { $_ -cnotin $current })
  if (-not $missing.Count) { return }
  $merged = [object[]]($current + $missing)
  if ($settings.permissions.PSObject.Properties['deny']) { $settings.permissions.deny = $merged }
  else { $settings.permissions | Add-Member -NotePropertyName deny -NotePropertyValue $merged }
  $json = (($settings | ConvertTo-Json -Depth 20) -replace '\r?\n', "`n") + "`n"
  [pscustomobject]@{ Path = $path; Text = $json }
}

$portableRules = Get-PortableServiceRules ([IO.File]::ReadAllText((Get-WorkspacePath $hub 'AGENTS.md')))
$body = @"
## Shared project context

- Service key: $ServiceKey.
- Read this repository's README and the task issue or PR before changing code.
- Search relevant docs and memory by service key, topic or error string.
- If a required document is missing, ask for the hub reference before deciding its contract.
- Use the project workflow skills. For handoff, record repo and branch or SHA, completed work, verification, and next step in the issue or PR.
- Include reusable lessons, service key and evidence in the handoff for the hub memory index. Use the memory-candidate label (or team equivalent) when authorized to update the tracker.

$portableRules
"@
if ($snapshot.Count) {
  $body += "`n`n### Shared context snapshot`n`n"
  $body += ($snapshot | ForEach-Object {
    "- [$($_.Path)](ai-context/shared/$($_.Path)) (SHA-256 $($_.Hash))"
  }) -join "`n"
}
$copilotBody = "Read the repository root AGENTS.md and linked snapshot files for full context.`n`n$portableRules"
$updates = @(
  Get-ManagedBlockUpdate 'AGENTS.md' $body
  Get-ManagedBlockUpdate 'CLAUDE.md' '@AGENTS.md'
  Get-ManagedBlockUpdate '.github/copilot-instructions.md' $copilotBody
  Get-ClaudeDenyUpdate
)
if (Test-Path -LiteralPath (Get-WorkspacePath $target 'GEMINI.md') -PathType Leaf) {
  Write-Warning 'GEMINI.md is legacy since template 1.3.0 (Antigravity reads AGENTS.md); delete it from the service repo.'
}
if ($Check -and $updates.Count) { throw 'Service project instructions are missing or out of date.' }

$managedPattern = '^(?:(?:\.agents|\.claude)/skills/[^/]+/.+|ai-context/shared/(?:docs/.+|ai-context/(?:project-context\.md|memory/[^/]+\.md|working/(?:issues-open|sprint-current)\.md)|server-config\.example\.md))$'
Sync-WorkspaceFiles $target $files $manifest $managedPattern -Check:$Check -ManualContext $manualContext -AutoServiceMemory $autoServiceMemory
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
foreach ($update in $updates) {
  [void][IO.Directory]::CreateDirectory((Split-Path -Parent $update.Path))
  [IO.File]::WriteAllText($update.Path, $update.Text, $utf8NoBom)
}
Write-Host "Service context is in sync ($ServiceKey)."
