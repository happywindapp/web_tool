# Vendor One Editor's OCR engine (image tab "Lấy text") as lazy classic scripts that run inside a Blob Worker (js/core/blob-worker-host.js):
#   tools/vendor/tesseract-ocr-<ver>/tesseract-core-simd-lstm.js   tesseract.js-core (Tesseract 5 + Leptonica, emscripten, LSTM only, WASM SIMD) — OEWorkerLibs.tesseract
#   tools/vendor/tesseract-ocr-<ver>/tesseract-lang-eng.js         English model (tessdata 4.0.0_best_int, gzip)                               — OEWorkerLibs.tessEng
#   tools/vendor/tesseract-ocr-<ver>/tesseract-lang-vie.js         Vietnamese model (tessdata 4.0.0_best_int, gzip)                            — OEWorkerLibs.tessVie
# The .wasm and the .traineddata.gz are embedded as base64 (file:// cannot fetch them); no eval / new Function in the glue.
# Dev step that downloads from npm; the tool itself makes no network call. Usage: pwsh scripts/vendor-one-editor-tesseract-ocr.ps1
$ErrorActionPreference = 'Stop'

$coreVer = '6.1.2'
$dataVer = '1.0.0'

$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "tools/vendor/tesseract-ocr-$coreVer"
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("one-editor-tesseract-" + [guid]::NewGuid().ToString('N'))
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Write-Text([string]$path, [string]$text) { [IO.File]::WriteAllText($path, $text, $utf8) }
function B64([string]$path) { [Convert]::ToBase64String([IO.File]::ReadAllBytes($path)) }
function Wrap([string]$name, [string]$body) { "(globalThis.OEWorkerLibs = globalThis.OEWorkerLibs || {}).$name = function () {`n'use strict';`nvar bytes = function (s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };`n$body`n};`n" }

try {
  New-Item -ItemType Directory -Force $tmp | Out-Null
  Push-Location $tmp
  try {
    npm init -y --silent | Out-Null
    npm install --save-exact --no-audit --no-fund --silent "tesseract.js-core@$coreVer" "@tesseract.js-data/eng@$dataVer" "@tesseract.js-data/vie@$dataVer" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed' }
  } finally { Pop-Location }
  $nm = Join-Path $tmp 'node_modules'
  New-Item -ItemType Directory -Force $outDir | Out-Null
  Get-ChildItem $outDir -File | Remove-Item

  # Core: emscripten MODULARIZE factory TesseractCore(opts) → Promise<Module>; wasmBinary given ⇒ no fetch. The UMD tail sees no module / define in a worker.
  $glue = [IO.File]::ReadAllText("$nm/tesseract.js-core/tesseract-core-simd-lstm.js", $utf8) -replace '(?m)^//# sourceMappingURL=.*$', ''
  if ($glue -match 'new Function|\beval\(') { throw 'tesseract core glue uses eval / new Function (blocked by the CSP)' }
  $body = $glue + "`nvar WASM = '" + (B64 "$nm/tesseract.js-core/tesseract-core-simd-lstm.wasm") + "';`n" +
    "return { version: '$coreVer', create: function (opts) { opts = opts || {}; opts.wasmBinary = bytes(WASM); return TesseractCore(opts); } };"
  Write-Text (Join-Path $outDir 'tesseract-core-simd-lstm.js') (Wrap 'tesseract' $body)

  foreach ($l in 'eng', 'vie') {
    $name = 'tess' + $l.Substring(0, 1).ToUpper() + $l.Substring(1)
    $body = "var GZ = '" + (B64 "$nm/@tesseract.js-data/$l/4.0.0_best_int/$l.traineddata.gz") + "';`nreturn { code: '$l', gz: function () { return bytes(GZ); } };"
    Write-Text (Join-Path $outDir "tesseract-lang-$l.js") (Wrap $name $body)
  }

  $lic = "===== tesseract.js-core $coreVer (Apache-2.0): Tesseract OCR 5 (Apache-2.0, Google / tesseract-ocr contributors) + Leptonica (BSD-2-Clause, Dan Bloomberg) built with emscripten =====`n" +
    [IO.File]::ReadAllText("$nm/tesseract.js-core/LICENSE") +
    "`n===== @tesseract.js-data/eng + @tesseract.js-data/vie $dataVer (MIT packaging): traineddata from github.com/tesseract-ocr/tessdata 4.0.0_best_int (Apache-2.0) =====`n" +
    "Leptonica license: http://www.leptonica.org/about-the-license.html (BSD-2-Clause)`n"
  Write-Text (Join-Path $outDir 'tesseract-ocr-LICENSES.txt') $lic

  Get-ChildItem $outDir -File | ForEach-Object { '{0,12:N0} B  {1}' -f $_.Length, $_.FullName.Substring($root.Length + 1) }
} finally {
  Set-Location $root
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
