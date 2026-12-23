# Vendor One Editor's PDF libraries (phase 18) as lazy classic scripts (file:// blocks ES modules; esbuild → IIFE):
#   tools/vendor/pdfjs-<ver>/pdfjs.min.js                 pdf.js display API → globalThis.pdfjsLib (render, text, outline, attachments)
#   tools/vendor/pdfjs-<ver>/pdfjs-worker.js              OEWorkerLibs.pdfjsWorker = function () { pdf.worker }: the page turns it into a Blob Worker (GlobalWorkerOptions.workerPort); in a worker scope it starts itself
#   tools/vendor/pdfjs-<ver>/pdfjs-image-decoders.js      OEWorkerLibs.pdfjsWasm: JBIG2 + JPX (OpenJPEG) .wasm as base64, loaded only when the worker asks for them through BinaryDataFactory (ICC/qcms is not: the worker fetches it synchronously)
#   tools/vendor/pdf-lib-cantoo-<ver>/pdf-lib.min.js      OEWorkerLibs.pdfLib = function () { return PDFLib } (@cantoo/pdf-lib: pdf-lib fork with password open / AES-256 save)
#   tools/vendor/pdf-lib-cantoo-<ver>/fontkit.min.js      OEWorkerLibs.fontkit (embedding TrueType fonts: the 14 standard fonts have no Vietnamese letters)
#   tools/vendor/pdf-lib-cantoo-<ver>/be-vietnam-pro-regular.js  OEWorkerLibs.pdfFontVi = function () { return "<TTF base64>" } (SIL OFL 1.1)
# Dev step that downloads (npm + GitHub raw); the tool itself makes no network call. Usage: pwsh scripts/vendor-one-editor-pdf-libraries.ps1 [-OutDir <dir>]
param([string]$OutDir = '')
$ErrorActionPreference = 'Stop'

$pdfjsVer = '6.5.438'
$pdfLibVer = '2.11.1'
$fontkitVer = '2.0.12'
$esbuildVer = '0.28.2'
$fontCommit = 'main'

$root = Split-Path -Parent $PSScriptRoot
$vendorDir = if ($OutDir) { $OutDir } else { Join-Path $root 'tools/vendor' }
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("one-editor-pdf-libs-" + [guid]::NewGuid().ToString('N'))
$utf8 = New-Object System.Text.UTF8Encoding($false)
function Write-Text([string]$path, [string]$text) { [IO.File]::WriteAllText($path, $text, $utf8) }
function Read-Text([string]$path) { [IO.File]::ReadAllText($path, $utf8) -replace '(?m)^//# sourceMappingURL=.*$', '' }
function Wrap([string]$name, [string]$body, [string]$ret) {
  "(globalThis.OEWorkerLibs = globalThis.OEWorkerLibs || {}).$name = function () {`n$body`nreturn $ret;`n};`n"
}
function New-Out([string]$dir) { $d = Join-Path $vendorDir $dir; New-Item -ItemType Directory -Force $d | Out-Null; Get-ChildItem $d -File | Remove-Item; $d }

try {
  New-Item -ItemType Directory -Force $tmp | Out-Null
  Push-Location $tmp
  try {
    npm init -y --silent | Out-Null
    npm install --save-exact --no-audit --no-fund --silent "pdfjs-dist@$pdfjsVer" "@cantoo/pdf-lib@$pdfLibVer" "@cantoo/fontkit@$fontkitVer" "esbuild@$esbuildVer" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed' }
    $fontBase = "https://raw.githubusercontent.com/google/fonts/$fontCommit/ofl/bevietnampro"
    Invoke-WebRequest "$fontBase/BeVietnamPro-Regular.ttf" -OutFile (Join-Path $tmp 'font.ttf') -UseBasicParsing
    Invoke-WebRequest "$fontBase/OFL.txt" -OutFile (Join-Path $tmp 'OFL.txt') -UseBasicParsing

    Write-Text "$tmp/pdfjs-entry.mjs" "import * as pdfjsLib from 'pdfjs-dist/build/pdf.min.mjs';`nglobalThis.pdfjsLib = pdfjsLib;`n"
    Write-Text "$tmp/worker-entry.mjs" "import 'pdfjs-dist/build/pdf.worker.min.mjs';`n"
    Write-Text "$tmp/pdflib-entry.mjs" "export * from '@cantoo/pdf-lib';`n"
    Write-Text "$tmp/fontkit-entry.mjs" "import * as fk from '@cantoo/fontkit';`nexport default (fk.default || fk);`n"
    # import.meta only feeds pdf.js's Node.js / fake-worker paths, never taken here ⇒ the IIFE warning is silenced.
    Write-Text "$tmp/bundle.mjs" @'
import { build } from 'esbuild';
const [outDir] = process.argv.slice(2);
const common = { bundle: true, minify: true, format: 'iife', target: 'es2022', platform: 'browser', legalComments: 'none', logLevel: 'error' };
await build({ ...common, entryPoints: ['pdfjs-entry.mjs'], outfile: `${outDir}/pdfjs.js` });
await build({ ...common, entryPoints: ['worker-entry.mjs'], outfile: `${outDir}/worker.js` });
await build({ ...common, entryPoints: ['pdflib-entry.mjs'], outfile: `${outDir}/pdflib.js`, globalName: '__pdfLib' });
await build({ ...common, entryPoints: ['fontkit-entry.mjs'], outfile: `${outDir}/fontkit.js`, globalName: '__fontkit' });
'@
    New-Item -ItemType Directory -Force "$tmp/out" | Out-Null
    node bundle.mjs "$tmp/out"
    if ($LASTEXITCODE -ne 0) { throw 'esbuild failed' }
  } finally { Pop-Location }
  $nm = Join-Path $tmp 'node_modules'

  $out = New-Out "pdfjs-$pdfjsVer"
  Write-Text (Join-Path $out 'pdfjs.min.js') (Read-Text "$tmp/out/pdfjs.js")
  Write-Text (Join-Path $out 'pdfjs-worker.js') (Wrap 'pdfjsWorker' (Read-Text "$tmp/out/worker.js") 'globalThis.pdfjsWorker')
  $lic = "===== pdf.js $pdfjsVer (Apache-2.0) =====`n" + [IO.File]::ReadAllText("$nm/pdfjs-dist/LICENSE")
  $wasm = "$nm/pdfjs-dist/wasm"
  $b64 = { param($f) [Convert]::ToBase64String([IO.File]::ReadAllBytes("$wasm/$f")) }
  Write-Text (Join-Path $out 'pdfjs-image-decoders.js') (Wrap 'pdfjsWasm' '' "{ 'jbig2.wasm': '$(& $b64 'jbig2.wasm')', 'openjpeg.wasm': '$(& $b64 'openjpeg.wasm')' }")
  foreach ($f in 'LICENSE_JBIG2', 'LICENSE_PDFJS_JBIG2', 'LICENSE_OPENJPEG', 'LICENSE_PDFJS_OPENJPEG') { $lic += "`n===== $f =====`n" + [IO.File]::ReadAllText("$wasm/$f") }
  Write-Text (Join-Path $out 'pdfjs-LICENSE.txt') $lic

  $out = New-Out "pdf-lib-cantoo-$pdfLibVer"
  Write-Text (Join-Path $out 'pdf-lib.min.js') (Wrap 'pdfLib' (Read-Text "$tmp/out/pdflib.js") '__pdfLib')
  Write-Text (Join-Path $out 'fontkit.min.js') (Wrap 'fontkit' (Read-Text "$tmp/out/fontkit.js") '__fontkit.default')
  $ttf = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$tmp/font.ttf"))
  Write-Text (Join-Path $out 'be-vietnam-pro-regular.js') (Wrap 'pdfFontVi' '' "'$ttf'")
  $pdfLibLic = Get-ChildItem "$nm/@cantoo/pdf-lib" -Filter 'LICENSE*' -File | Select-Object -First 1
  $fkLic = Get-ChildItem "$nm/@cantoo/fontkit" -Filter 'LICENSE*' -File | Select-Object -First 1
  Write-Text (Join-Path $out 'pdf-lib-LICENSE.txt') (
    "===== @cantoo/pdf-lib $pdfLibVer (MIT; bundles fflate (MIT), tslib (0BSD) and its other npm dependencies) =====`n" + [IO.File]::ReadAllText($pdfLibLic.FullName) +
    "`n===== @cantoo/fontkit $fontkitVer (MIT) =====`n" + $(if ($fkLic) { [IO.File]::ReadAllText($fkLic.FullName) } else { "License: MIT (declared in package.json)`n" }) +
    "`n===== Be Vietnam Pro Regular (SIL Open Font License 1.1), github.com/google/fonts ofl/bevietnampro =====`n" + [IO.File]::ReadAllText("$tmp/OFL.txt"))

  foreach ($d in "pdfjs-$pdfjsVer", "pdf-lib-cantoo-$pdfLibVer") {
    Get-ChildItem (Join-Path $vendorDir $d) -File | ForEach-Object { '{0,12:N0} B  {1}' -f $_.Length, $_.FullName }
  }
} finally {
  Set-Location $root
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
