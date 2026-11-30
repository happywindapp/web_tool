# Vendor @cfworker/json-schema (phase 15d, JSON Schema validate in One Editor) as a lazy classic script:
#   tools/vendor/cfworker-json-schema-<ver>/cfworker-json-schema.js   OEWorkerLibs.cfworkerJsonSchema = function () { …CommonJS files in a tiny require()…; return { Validator, validate, … }; }
#   tools/vendor/cfworker-json-schema-<ver>/cfworker-json-schema-LICENSE.txt   MIT
# The validator interprets schemas (no code generation): no eval / new Function (checked by this script), so it runs under the page CSP. Dev step (npm + GitHub LICENSE); the tool makes no network call.
# Usage: pwsh scripts/vendor-one-editor-json-schema-validator.ps1
$ErrorActionPreference = 'Stop'

$ver = '4.1.6'
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "tools/vendor/cfworker-json-schema-$ver"
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("one-editor-jsonschema-" + [guid]::NewGuid().ToString('N'))
$utf8 = New-Object System.Text.UTF8Encoding($false)

try {
  New-Item -ItemType Directory -Force $tmp | Out-Null
  Push-Location $tmp
  try {
    npm pack "@cfworker/json-schema@$ver" --silent | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'npm pack failed' }
    tar -xzf "cfworker-json-schema-$ver.tgz"
  } finally { Pop-Location }
  $dir = Join-Path $tmp 'package/dist/commonjs'
  $mods = foreach ($f in Get-ChildItem $dir -File -Filter '*.js' | Sort-Object Name) {
    $body = [IO.File]::ReadAllText($f.FullName, $utf8) -replace '(?m)^//# sourceMappingURL=.*$', ''
    if ($body -match '\beval\s*\(|new\s+Function\b') { throw "$($f.Name) now uses eval / new Function — the page CSP has no unsafe-eval" }
    "  " + ('"./' + $f.Name + '"') + ": function (module, exports, require) {`n$body`n  },"
  }
  $js = "(globalThis.OEWorkerLibs = globalThis.OEWorkerLibs || {}).cfworkerJsonSchema = function () {`n" +
    "var defs = {`n" + ($mods -join "`n") + "`n};`n" +
    "var cache = {};`nfunction req(id) { if (cache[id]) return cache[id].exports; if (!defs[id]) throw new Error('module ' + id); var m = cache[id] = { exports: {} }; defs[id](m, m.exports, req); return m.exports; }`n" +
    "return req('./index.js');`n};`n"
  New-Item -ItemType Directory -Force $outDir | Out-Null
  Get-ChildItem $outDir -File | Remove-Item
  [IO.File]::WriteAllText((Join-Path $outDir 'cfworker-json-schema.js'), $js, $utf8)
  $lic = (Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/cfworker/cfworker/main/LICENSE.md' -TimeoutSec 30).Content
  if ($lic -notmatch 'MIT License') { throw 'LICENSE.md of cfworker/cfworker is not MIT any more — check before vendoring' }
  [IO.File]::WriteAllText((Join-Path $outDir 'cfworker-json-schema-LICENSE.txt'), "===== @cfworker/json-schema $ver (MIT), https://github.com/cfworker/cfworker =====`n" + $lic, $utf8)
  Get-ChildItem $outDir -File | ForEach-Object { '{0,10:N0} B  {1}' -f $_.Length, $_.FullName.Substring($root.Length + 1) }
} finally {
  Set-Location $root
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
