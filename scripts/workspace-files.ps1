function Get-WorkspacePath($Root, $RelativePath) {
  if ($RelativePath -notmatch '^[^\\/:]+(?:/[^\\/:]+)*$' -or
      ($RelativePath.Split('/') | Where-Object { $_ -eq '.' -or $_ -eq '..' })) {
    throw "Invalid workspace path: $RelativePath"
  }
  $path = $Root
  foreach ($part in $RelativePath.Split('/')) {
    if ($part -match '[<>:"|?*\x00-\x1f]|[. ]$') { throw "Invalid workspace path: $RelativePath" }
    $path = Join-Path $path $part
    $item = Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      throw "Linked workspace path: $RelativePath"
    }
  }
  $path
}

function Get-ScaffoldFiles($Root) {
  $paths = @(
    'AGENTS.md', 'CLAUDE.md', '.github/copilot-instructions.md', 'server-config.example.md',
    'ai-context/project-context.md', 'ai-context/prompts/3_system-documentation.md',
    'docs/INDEX.md', 'docs/services-registry.md', 'docs/glossary.md', 'docs/business/README.md',
    'docs/architecture/README.md', 'docs/data-models/README.md', 'docs/api-contracts/README.md',
    'docs/security/README.md', 'docs/deployment/README.md', 'docs/diagrams/README.md',
    'docs/diagrams/template-how-it-works.md', 'docs/decisions/README.md'
  )
  foreach ($relativePath in $paths) {
    $path = Get-WorkspacePath $Root $relativePath
    if (Test-Path -LiteralPath $path -PathType Leaf) { Get-Item -LiteralPath $path -Force }
  }
}

function Get-GeneratedScaffoldBlocks($Root) {
  $blocks = [ordered]@{
    'CLAUDE.md' = 'plugin-hints'
    '.github/copilot-instructions.md' = 'service-rules'
    'docs/services-registry.md' = 'services-registry'
    'server-config.example.md' = 'env'
  }
  foreach ($relativePath in $blocks.Keys) {
    $path = Get-WorkspacePath $Root $relativePath
    $name = $blocks[$relativePath]
    $begin = "<!-- BEGIN gen:$name -->"
    $end = "<!-- END gen:$name -->"
    $pattern = "(?s)$begin.*?$end"
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Missing $relativePath" }
    $content = [IO.File]::ReadAllText($path)
    if ([regex]::Matches($content, $begin).Count -ne 1 -or [regex]::Matches($content, $end).Count -ne 1 -or
        $content -cnotmatch $pattern) {
      throw "Missing or malformed $name markers in $relativePath"
    }
    [pscustomobject]@{ Path = $path; Name = $name; Begin = $begin; End = $end; Pattern = $pattern }
  }
}

function Get-PortableServiceRules($AgentsText) {
  $match = [regex]::Match($AgentsText, '(?ms)^<!-- BEGIN shared:service-rules -->\r?\n(.*?)^<!-- END shared:service-rules -->')
  if (-not $match.Success) { throw 'Missing portable service rules in AGENTS.md.' }
  $match.Groups[1].Value.TrimEnd()
}

function Get-ServiceMemoryPaths($Root, $ServiceKey) {
  $directory = Get-WorkspacePath $Root 'ai-context/memory'
  if (-not (Test-Path -LiteralPath $directory -PathType Container)) { return }
  foreach ($item in (Get-ChildItem -LiteralPath $directory -Filter '*.md' -File | Sort-Object Name)) {
    if ($item.Name -ceq 'README.md') { continue }
    $relative = "ai-context/memory/$($item.Name)"
    if ((Test-ProtectedWorkspacePath $relative) -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
    $text = [IO.File]::ReadAllText((Get-WorkspacePath $Root $relative))
    $fm = [regex]::Match($text, '(?s)^---\r?\n(.*?)\r?\n---(?=\r?\n|$)')
    if (-not $fm.Success) { continue }
    $svc = [regex]::Match($fm.Groups[1].Value, '(?m)^service:[ \t]*([^\r\n#]+)')
    if (-not $svc.Success) { continue }
    $targets = @($svc.Groups[1].Value.Trim().Trim('[', ']') -split ',' |
      ForEach-Object { $_.Trim().Trim('"', "'") } | Where-Object { $_ })
    if ($targets -contains 'workspace' -or $targets -contains 'all' -or $targets -contains $ServiceKey) {
      "ai-context/memory/$($item.Name)"
    }
  }
}

function Get-SharedSkillFiles($Root) {
  $directory = Get-WorkspacePath $Root '.agents/skills'
  if (-not (Test-Path -LiteralPath $directory -PathType Container)) { throw 'Missing .agents/skills' }
  $skills = @(Get-ChildItem -LiteralPath $directory -Directory -Force)
  if (-not $skills.Count) { throw 'No skills in .agents/skills' }
  foreach ($skill in $skills) {
    $skillPath = Get-WorkspacePath $Root ".agents/skills/$($skill.Name)"
    $entries = @(Get-ChildItem -LiteralPath $skillPath -Force)
    if (-not ($entries | Where-Object { -not $_.PSIsContainer -and $_.Name -ceq 'SKILL.md' })) {
      throw "Missing SKILL.md in $($skill.Name)"
    }
    Get-SkillAssets $entries $directory
  }
}

function Get-SkillAssets($Entries, $Directory) {
  foreach ($item in $Entries) {
    $relativePath = $item.FullName.Substring($Directory.Length + 1).Replace('\', '/')
    if ((Test-ProtectedWorkspacePath $relativePath) -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      throw "Local, protected or linked skill entry: $relativePath"
    }
    if ($item.PSIsContainer) {
      Get-SkillAssets (Get-ChildItem -LiteralPath $item.FullName -Force) $Directory
    } else {
      [pscustomobject]@{ RelativePath = $relativePath; Source = $item.FullName }
    }
  }
}

function Test-ProtectedWorkspacePath($RelativePath) {
  $RelativePath -match '(?:^|/)(?:\.env[^/]*|[^/]*\.local|server-config\.md|secrets\.[^/]*|\.git)(?:/|$)'
}

function Get-WorkspaceFileHash($Path) {
  if ($Path -notmatch '\.(?:md|txt|json|ya?ml|toml|ps1|sh|py|js|ts|csv|xml|html|css|svg)$') {
    return (Get-FileHash -LiteralPath $Path).Hash.ToLowerInvariant()
  }
  $text = [IO.File]::ReadAllText($Path).Replace("`r`n", "`n")
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    $bytes = [Text.Encoding]::UTF8.GetBytes($text)
    [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
  } finally {
    $sha.Dispose()
  }
}

function Get-HubClaudeDenyRules($Root) {
  $path = Get-WorkspacePath $Root '.claude/settings.json'
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw 'Missing hub .claude/settings.json' }
  $settings = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($path))
  $deny = $settings.permissions.deny
  if ($deny -isnot [array]) { throw 'Hub permissions.deny must be an array.' }
  foreach ($shell in 'Bash', 'PowerShell') {
    foreach ($command in 'git commit *', 'git push *', 'git -C * commit *', 'git -C * push *', 'gh pr create *') {
      $required = "$shell($command)"
      if ($required -cnotin $deny) { throw "Missing hub deny rule: $required" }
    }
  }
  $deny
}

function Sync-WorkspaceFiles($Root, $Files, $Manifest, $ManagedPattern, [switch]$Check, [string[]]$ManualContext, [bool]$AutoServiceMemory) {
  $manifestPath = Get-WorkspacePath $Root $Manifest
  $previous = @{}
  $hasManifest = Test-Path -LiteralPath $manifestPath -PathType Leaf
  if ($hasManifest) {
    $state = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($manifestPath))
    if (-not $state -or -not $state.PSObject.Properties['files']) { throw "Invalid manifest: $Manifest" }
    foreach ($entry in $state.files) {
      if (-not $entry.path -or $entry.sha256 -cnotmatch '^[a-f0-9]{64}$' -or $previous.ContainsKey($entry.path)) {
        throw "Invalid file record in $Manifest"
      }
      $previous[$entry.path] = $entry.sha256
    }
  }
  $changes = @()
  $entries = @()
  foreach ($relativePath in @(@($previous.Keys) + @($Files.Keys) | Sort-Object -Unique)) {
    if ($relativePath -cnotmatch $ManagedPattern -or $relativePath -eq $Manifest -or
        (Test-ProtectedWorkspacePath $relativePath)) {
      throw "Path outside managed files: $relativePath"
    }
    $path = Get-WorkspacePath $Root $relativePath
    $exists = Test-Path -LiteralPath $path
    $source = $Files[$relativePath]
    $expected = if ($source) { Get-WorkspaceFileHash $source }
    if ($source) { $entries += [ordered]@{ path = $relativePath; sha256 = $expected } }
    $actual = if ($exists) { Get-WorkspaceFileHash $path }
    if ($source -and $exists -and $expected -ceq $actual) { continue }
    if ($exists -and $actual -cne $previous[$relativePath]) {
      throw "Modified or unmanaged file: $relativePath"
    }
    if ($source -or $exists) { $changes += [pscustomobject]@{ Path = $path; Source = $source } }
  }
  $manifestChanged = -not $hasManifest -or $entries.Count -ne $previous.Count -or
    [bool]($entries | Where-Object { $previous[$_.path] -cne $_.sha256 })
  $payload = [ordered]@{ files = $entries }
  if ($PSBoundParameters.ContainsKey('AutoServiceMemory')) {
    $payload.autoServiceMemory = $AutoServiceMemory
    if (-not $hasManifest -or $state.autoServiceMemory -isnot [bool] -or $state.autoServiceMemory -ne $AutoServiceMemory) { $manifestChanged = $true }
  }
  if ($PSBoundParameters.ContainsKey('ManualContext')) {
    $payload.manualContext = @($ManualContext)
    if (-not $hasManifest -or -not $state.PSObject.Properties['manualContext'] -or
        (($state.manualContext -join "`n") -cne ($ManualContext -join "`n"))) { $manifestChanged = $true }
  }
  if ($Check) {
    if ($changes.Count -or $manifestChanged) { throw "Generated files are missing or out of date ($Manifest)." }
    return
  }
  foreach ($change in $changes) {
    if ($change.Source) {
      [void][IO.Directory]::CreateDirectory((Split-Path -Parent $change.Path))
      [IO.File]::Copy($change.Source, $change.Path, $true)
    } else {
      [IO.File]::Delete($change.Path)
    }
  }
  if ($manifestChanged) {
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $manifestPath))
    $json = (($payload | ConvertTo-Json -Depth 4) -replace '\r?\n', "`n") + "`n"
    [IO.File]::WriteAllText($manifestPath, $json)
  }
}
