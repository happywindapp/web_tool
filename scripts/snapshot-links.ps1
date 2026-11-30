function Get-SnapshotLinkWarnings($Snapshot, $Files) {
  foreach ($entry in $Snapshot) {
    $text = [IO.File]::ReadAllText($Files["ai-context/shared/$($entry.Path)"])
    $text = [regex]::Replace($text, '(?ms)^[ \t]*(`{3,}|~{3,})[^\r\n]*\r?\n.*?^[ \t]*\1[ \t]*\r?$', '')
    $text = [regex]::Replace($text, '(`+)(?!`)[^\r\n]*?\1(?!`)', '')
    foreach ($match in [regex]::Matches($text, '\]\(\s*(?:<(?<link>[^>]+)>|(?<link>[^\s)]+))(?:\s+["''][^)]*["''])?\s*\)')) {
      $link = $match.Groups['link'].Value
      if ($link -match '^(?:[a-z][a-z0-9+.-]*:|//|#)' ) { continue }
      $path = [uri]::UnescapeDataString(($link -split '[?#]', 2)[0])
      if (-not $path) { continue }
      $parts = New-Object System.Collections.Generic.List[string]
      if ($entry.Path.Contains('/')) {
        foreach ($part in (($entry.Path -replace '/[^/]+$', '') -split '/')) { $parts.Add($part) }
      }
      $outside = $path.StartsWith('/') -or $path.Contains('\')
      foreach ($part in ($path -split '/')) {
        if ($part -eq '..') {
          if ($parts.Count) { $parts.RemoveAt($parts.Count - 1) } else { $outside = $true }
        } elseif ($part -and $part -ne '.') { $parts.Add($part) }
      }
      $resolved = $parts -join '/'
      $key = "ai-context/shared/$resolved"
      $found = -not $path.EndsWith('/') -and $Files.Keys -ccontains $key
      if (-not $found) {
        $prefix = $key.TrimEnd('/') + '/'
        foreach ($fileKey in $Files.Keys) {
          if ($fileKey.StartsWith($prefix, [StringComparison]::Ordinal)) {
            $found = $true
            break
          }
        }
      }
      if ($outside -or -not $found) {
        "Snapshot link missing: $($entry.Path) -> $link (select the required file with -ContextFile or use a hub reference)"
      }
    }
  }
}
