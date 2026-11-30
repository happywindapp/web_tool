#!/usr/bin/env pwsh
# validate-template.ps1 - sanity-check the AI-Native Workspace template (run after apply-template.ps1, or anytime on the hub itself).
# Checks: (1) unfilled project tokens, (2) broken links in index docs, (3) skill frontmatter & Claude sync, (4) AGENTS.md/Copilot/VSCode/memory checks, (5) legacy layout.
[CmdletBinding()]
param(
  [string]$Config,
  [string]$Root
)
$ErrorActionPreference = 'Stop'
if (-not $Root) { $Root = Join-Path $PSScriptRoot '..' }
$Root = (Resolve-Path -LiteralPath $Root).ProviderPath
if (-not $Config) { $Config = Join-Path $Root 'template.config.json' }
. (Join-Path $PSScriptRoot 'workspace-files.ps1')
. (Join-Path $PSScriptRoot 'snapshot-links.ps1')

$errors   = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]
$infos    = New-Object System.Collections.Generic.List[string]
$hasConfig = Test-Path $Config
# Generated blocks come from template.config.json; a workspace without it has nothing to generate.
if ($hasConfig) {
  try {
    $null = @(Get-GeneratedScaffoldBlocks $Root)
  } catch {
    $errors.Add("[generated-block] $($_.Exception.Message)")
  }
}

# 1. Declared project tokens (scalars + tokenMap keys) must not remain unfilled after apply-template.ps1
$stampPath = Get-WorkspacePath $Root '.template-version'
$applied = Test-Path -LiteralPath $stampPath
if ($hasConfig) {
  $cfg = [System.IO.File]::ReadAllText((Resolve-Path $Config).Path) | ConvertFrom-Json
  $projectTokens = New-Object System.Collections.Generic.HashSet[string]
  foreach ($p in $cfg.scalars.PSObject.Properties)  { [void]$projectTokens.Add($p.Name) }
  foreach ($p in $cfg.tokenMap.PSObject.Properties) { [void]$projectTokens.Add($p.Name) }

  $unknownCount = 0
  $unfilledCount = 0
  foreach ($f in (Get-ScaffoldFiles $Root)) {
    $text = [System.IO.File]::ReadAllText($f.FullName)
    $relPath = $f.FullName.Substring($Root.Length + 1)
    foreach ($m in [regex]::Matches($text, '\{\{([^{}]+)\}\}')) {
      $tok = $m.Groups[1].Value
      if ($projectTokens.Contains($tok)) {
        $unfilledCount++
        if ($applied) { $errors.Add("[unfilled-token] ${relPath}: {{$tok}} should have been replaced by apply-template.ps1") }
      } else {
        $unknownCount++
      }
    }
  }
  if (-not $applied -and $unfilledCount -gt 0) {
    $infos.Add("$unfilledCount declared-token placeholder(s) found, but no .template-version stamp -> raw template (not yet applied).")
  }
  if ($unknownCount -gt 0) {
    $infos.Add("$unknownCount other {{...}} placeholder(s) found (use-time tokens like {{repo}}/{{host}} or examples - expected).")
  }
} else {
  $infos.Add('template.config.json not found - skipping generated blocks and project token check')
}

# 2. Relative links in index-style docs must resolve on disk
foreach ($rel in 'docs\INDEX.md', 'docs\decisions\README.md', 'README.md', '.agents\skills\README.md', 'ai-context\memory\README.md') {
  $indexPath = Get-WorkspacePath $Root ($rel.Replace('\', '/'))
  if (-not (Test-Path $indexPath)) { $warnings.Add("$rel not found"); continue }
  $text = [System.IO.File]::ReadAllText($indexPath)
  foreach ($m in [regex]::Matches($text, '\]\(([^)#]+)\)')) {
    $link = $m.Groups[1].Value
    if ($link -match '^([a-z]+:)?//') { continue }
    $target = Join-Path (Split-Path $indexPath) $link
    if (-not (Test-Path $target)) { $errors.Add("[broken-link] $rel -> $link (resolved: $target)") }
  }
}

# 3. Skill metadata and generated Claude distribution
try {
  foreach ($file in (Get-SharedSkillFiles $Root | Where-Object { $_.RelativePath -cmatch '^[^/]+/SKILL\.md$' })) {
    $name = $file.RelativePath.Split('/')[0]
    $text = [IO.File]::ReadAllText($file.Source)
    $frontmatter = [regex]::Match($text, '(?s)^---\r?\n(.*?)\r?\n---(?=\r?\n|$)').Groups[1].Value
    $nameLine = '(?m)^name:[ \t]*["'']?' + [regex]::Escape($name) + '["'']?[ \t]*\r?$'
    if ($name.Length -gt 64 -or $name -cnotmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$' -or $frontmatter -cnotmatch $nameLine) {
      $errors.Add("[skill-name] $($file.RelativePath) must have a valid name matching the folder")
    }
    if ($frontmatter -notmatch '(?m)^description:[ \t]*(\S[^\r\n]*)\r?$' -or
        $Matches[1].Trim() -in @('""', "''", 'null', '~', '|', '>', '|-', '>-', '|+', '>+') -or $Matches[1].Trim().Length -gt 1024) {
      $errors.Add("[skill-description] $($file.RelativePath) must have a non-empty single-line description (<= 1024 chars)")
    }
  }
  & (Join-Path $PSScriptRoot 'sync-claude-skills.ps1') -Root $Root -Check
} catch {
  $errors.Add("[shared-skills] $($_.Exception.Message)")
}

# 4. Instruction files, size budgets, VS Code settings, and shared memory metadata
$agentsPath = Get-WorkspacePath $Root 'AGENTS.md'
$agentsRules = $null
if (-not (Test-Path -LiteralPath $agentsPath -PathType Leaf)) {
  $errors.Add('[agents-md] AGENTS.md missing')
} else {
  $agentsBytes = (Get-Item -LiteralPath $agentsPath).Length
  if ($agentsBytes -gt 24000) {
    $errors.Add("[agents-md-size] AGENTS.md is $agentsBytes bytes (> 24000 byte runtime cap; move details to docs/ or skills)")
  } elseif ($agentsBytes -gt 16000) {
    $warnings.Add("[agents-md-size] AGENTS.md is $agentsBytes bytes (> 16000 byte soft budget)")
  }
  try { $agentsRules = (Get-PortableServiceRules ([IO.File]::ReadAllText($agentsPath))) -replace '\r?\n', "`n" }
  catch { $errors.Add('[agents-md] AGENTS.md is missing the service rules block') }
}
$claudePath = Get-WorkspacePath $Root 'CLAUDE.md'
try { $null = Get-HubClaudeDenyRules $Root } catch { $errors.Add("[claude-settings] $($_.Exception.Message)") }
if (-not (Test-Path -LiteralPath $claudePath -PathType Leaf) -or
    [IO.File]::ReadAllText($claudePath) -notmatch '(?m)^@(?:\./)?AGENTS\.md[ \t]*\r?$') {
  $errors.Add('[agents-md] CLAUDE.md must import AGENTS.md')
}
$copilotPath = Get-WorkspacePath $Root '.github/copilot-instructions.md'
if (-not (Test-Path -LiteralPath $copilotPath -PathType Leaf)) {
  $errors.Add('[agents-md] .github/copilot-instructions.md missing')
} else {
  $copilotText = [IO.File]::ReadAllText($copilotPath)
  if ($copilotText -notmatch 'AGENTS\.md') { $errors.Add('[agents-md] Copilot instructions must reference AGENTS.md') }
  $copilotBlock = [regex]::Match($copilotText, '(?ms)^<!-- BEGIN gen:service-rules -->\r?\n(.*?)^<!-- END gen:service-rules -->')
  if ($null -ne $agentsRules -and (-not $copilotBlock.Success -or ($copilotBlock.Groups[1].Value.TrimEnd() -replace '\r?\n', "`n") -cne $agentsRules)) {
    $errors.Add('[copilot-sync] .github/copilot-instructions.md gen:service-rules block drifted from AGENTS.md')
  }
}
foreach ($relativePath in 'ai-context/project-context.md', 'docs/INDEX.md', 'ai-context/memory/README.md') {
  if (-not (Test-Path -LiteralPath (Get-WorkspacePath $Root $relativePath) -PathType Leaf)) {
    $errors.Add("[context] $relativePath missing")
  }
}
$memDir = Get-WorkspacePath $Root 'ai-context/memory'
$memIndexPath = Get-WorkspacePath $Root 'ai-context/memory/README.md'
if ((Test-Path -LiteralPath $memDir -PathType Container) -and (Test-Path -LiteralPath $memIndexPath -PathType Leaf)) {
  $memIndex = [IO.File]::ReadAllText($memIndexPath)
  foreach ($note in (Get-ChildItem -LiteralPath $memDir -Filter '*.md' -File | Where-Object { $_.Name -cne 'README.md' })) {
    $noteText = [IO.File]::ReadAllText($note.FullName)
    $fm = [regex]::Match($noteText, '(?s)^---\r?\n(.*?)\r?\n---(?=\r?\n|$)').Groups[1].Value
    if ($fm -notmatch '(?m)^applies-to:[ \t]*(?:all|claude|codex|copilot|antigravity)[ \t]*\r?$' -or
        $fm -notmatch '(?m)^date:[ \t]*\d{4}-\d{2}-\d{2}[ \t]*\r?$' -or
        $fm -notmatch '(?m)^service:[ \t]*\S[^\r\n]*\r?$' -or
        $fm -notmatch '(?m)^tags:[ \t]*\[[^\r\n]+\][ \t]*\r?$') {
      $errors.Add("[memory-frontmatter] ai-context/memory/$($note.Name) must declare applies-to, date, service, and tags")
    }
    # Notes are copied alone into service snapshots, so a relative link would fail every service -Check.
    $notePath = "ai-context/memory/$($note.Name)"
    foreach ($linkWarning in @(Get-SnapshotLinkWarnings @([pscustomobject]@{ Path = $notePath }) @{ "ai-context/shared/$notePath" = $note.FullName })) {
      $linkDetail = $linkWarning -replace ' \(select [^)]*\)', ''
      $errors.Add('[memory-link] ' + $linkDetail + ' - write the hub path as plain text instead of a relative link')
    }
    if ($memIndex -notmatch [regex]::Escape($note.Name)) {
      $warnings.Add("[memory-index] ai-context/memory/$($note.Name) is not listed in ai-context/memory/README.md")
    }
  }
}

# 5. Leftovers from template < 1.1.0
$legacyPaths = @('ai-context\skills', '.agent', '.github\skills', '.gemini\skills',
  'ai-context\memory\code-quality-gates-self-review-checklist-design-forks.md',
  'ai-context\memory\bilingual-technique-names-in-explanations.md')
$legacyPaths += 'feature', 'debug', 'review', 'refactor', 'pr-description' | ForEach-Object { "ai-context\prompts\$_.md" }
foreach ($rel in $legacyPaths) {
  if (Test-Path (Join-Path $Root $rel)) {
    $warnings.Add("[legacy] $rel still exists - template >= 1.1.0 uses AGENTS.md + .agents/skills; see migration in README.md")
  }
}
if (Test-Path -LiteralPath (Join-Path $Root 'GEMINI.md') -PathType Leaf) {
  $warnings.Add('[legacy] GEMINI.md still exists - template >= 1.3.0 drops it (Antigravity reads AGENTS.md natively); delete it')
}
$agentsSkills = Join-Path $Root '.agents\skills'
if ((Test-Path $agentsSkills) -and (Get-Item $agentsSkills -Force).LinkType) {
  $warnings.Add('[legacy] .agents/skills is a junction - must be a real committed dir')
}

# Report
Write-Host ''
Write-Host '=== validate-template ===' -ForegroundColor Cyan
if ($hasConfig -and ($cfg.PSObject.Properties.Name -contains 'templateVersion')) {
  Write-Host "templateVersion (config): $($cfg.templateVersion)" -ForegroundColor DarkGray
}
if (Test-Path $stampPath) { Write-Host "$(Get-Content $stampPath -Raw)" -ForegroundColor DarkGray }

Write-Host "Errors:   $($errors.Count)"   -ForegroundColor $(if ($errors.Count -gt 0)   { 'Red' }    else { 'Green' })
Write-Host "Warnings: $($warnings.Count)" -ForegroundColor $(if ($warnings.Count -gt 0) { 'Yellow' } else { 'Green' })
if ($errors.Count -gt 0)   { Write-Host "`n-- Errors --"   -ForegroundColor Red;      $errors   | ForEach-Object { Write-Host "  $_" } }
if ($warnings.Count -gt 0) { Write-Host "`n-- Warnings --" -ForegroundColor Yellow;   $warnings | ForEach-Object { Write-Host "  $_" } }
if ($infos.Count -gt 0)    { Write-Host "`n-- Info --"     -ForegroundColor DarkGray; $infos    | ForEach-Object { Write-Host "  $_" } }
Write-Host ''

if ($errors.Count -gt 0) { exit 1 } else { exit 0 }
