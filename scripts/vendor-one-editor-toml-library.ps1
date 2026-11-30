# Vendor smol-toml (phase 15c, TOML ⇄ JSON in One Editor) as a lazy classic script:
#   tools/vendor/smol-toml-<ver>/smol-toml.js     OEWorkerLibs.smolToml = function () { …CommonJS build…; return { parse, stringify, TomlDate, TomlError }; }
#   tools/vendor/smol-toml-<ver>/smol-toml-LICENSE.txt   BSD-3-Clause
# smol-toml has no eval / new Function (checked by this script). Dev step that downloads from npm; the tool makes no network call.
# Usage: pwsh scripts/vendor-one-editor-toml-library.ps1
$ErrorActionPreference = 'Stop'

$ver = '1.9.1'
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "tools/vendor/smol-toml-$ver"
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("one-editor-toml-" + [guid]::NewGuid().ToString('N'))
$utf8 = New-Object System.Text.UTF8Encoding($false)

try {
  New-Item -ItemType Directory -Force $tmp | Out-Null
  Push-Location $tmp
  try {
    npm pack "smol-toml@$ver" --silent | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'npm pack failed' }
    tar -xzf "smol-toml-$ver.tgz"
  } finally { Pop-Location }
  $pkg = Join-Path $tmp 'package'
  $body = [IO.File]::ReadAllText("$pkg/dist/index.cjs", $utf8) -replace '(?m)^//# sourceMappingURL=.*$', ''
  if ($body -match '\beval\s*\(|new\s+Function\b') { throw 'smol-toml now uses eval / new Function — the page CSP has no unsafe-eval' }
  $js = "(globalThis.OEWorkerLibs = globalThis.OEWorkerLibs || {}).smolToml = function () {`nvar module = { exports: {} }, exports = module.exports;`n$body`nreturn exports;`n};`n"
  New-Item -ItemType Directory -Force $outDir | Out-Null
  Get-ChildItem $outDir -File | Remove-Item
  [IO.File]::WriteAllText((Join-Path $outDir 'smol-toml.js'), $js, $utf8)
  [IO.File]::WriteAllText((Join-Path $outDir 'smol-toml-LICENSE.txt'), "===== smol-toml $ver (BSD-3-Clause), https://github.com/squirrelchat/smol-toml =====`n" + [IO.File]::ReadAllText("$pkg/LICENSE", $utf8), $utf8)
  Get-ChildItem $outDir -File | ForEach-Object { '{0,10:N0} B  {1}' -f $_.Length, $_.FullName.Substring($root.Length + 1) }
} finally {
  Set-Location $root
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
