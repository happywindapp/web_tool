# Vendor qrcode-generator (phase 15e, QR of the share link / selection in One Editor) as a lazy classic script:
#   tools/vendor/qrcode-generator-<ver>/qrcode-generator.js           OEWorkerLibs.qrcode = function () { …UMD build…; return qrcode; }
#   tools/vendor/qrcode-generator-<ver>/qrcode-generator-LICENSE.txt  MIT
# qrcode-generator has no eval / new Function (checked by this script). Dev step that downloads from npm / GitHub; the tool makes no network call.
# Usage: pwsh scripts/vendor-one-editor-qrcode-generator.ps1
$ErrorActionPreference = 'Stop'

$ver = '2.0.4'
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "tools/vendor/qrcode-generator-$ver"
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("one-editor-qr-" + [guid]::NewGuid().ToString('N'))
$utf8 = New-Object System.Text.UTF8Encoding($false)

try {
  New-Item -ItemType Directory -Force $tmp | Out-Null
  Push-Location $tmp
  try {
    npm pack "qrcode-generator@$ver" --silent | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'npm pack failed' }
    tar -xzf "qrcode-generator-$ver.tgz"
  } finally { Pop-Location }
  $pkg = Join-Path $tmp 'package'
  $body = [IO.File]::ReadAllText("$pkg/dist/qrcode.js", $utf8) -replace '(?m)^//# sourceMappingURL=.*$', ''
  if ($body -match '\beval\s*\(|new\s+Function\b') { throw 'qrcode-generator now uses eval / new Function — the page CSP has no unsafe-eval' }
  if ($body -notmatch "stringToBytesFuncs\['UTF-8'\]") { throw 'qrcode-generator no longer ships the UTF-8 byte encoder' }
  $js = "(globalThis.OEWorkerLibs = globalThis.OEWorkerLibs || {}).qrcode = function () {`nvar module = { exports: {} }, exports = module.exports, define;`n$body`nreturn module.exports;`n};`n"
  # The npm package has no LICENSE file: the repository's one, else the MIT header of the source.
  try { $lic = (Invoke-WebRequest -UseBasicParsing "https://raw.githubusercontent.com/kazuhikoarase/qrcode-generator/master/LICENSE").Content }
  catch { $lic = ([regex]::Match($body, '(?s)^//-+.*?//-+')).Value }
  if (-not $lic) { throw 'no license text found' }
  New-Item -ItemType Directory -Force $outDir | Out-Null
  Get-ChildItem $outDir -File | Remove-Item
  [IO.File]::WriteAllText((Join-Path $outDir 'qrcode-generator.js'), $js, $utf8)
  [IO.File]::WriteAllText((Join-Path $outDir 'qrcode-generator-LICENSE.txt'), "===== qrcode-generator $ver (MIT), https://github.com/kazuhikoarase/qrcode-generator =====`n" + $lic, $utf8)
  Get-ChildItem $outDir -File | ForEach-Object { '{0,10:N0} B  {1}' -f $_.Length, $_.FullName.Substring($root.Length + 1) }
} finally {
  Set-Location $root
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
