# Builds the technical report: paper/report.tex -> paper/out/Technical-Report.pdf, with Tectonic.
# Usage: pwsh paper/build.ps1 [-Facts]     (-Facts first regenerates generated/ and figures/ from the results records)
# Tectonic is one binary (https://tectonic-typesetting.github.io); it is looked up on PATH, then in ~\tools\tectonic.
param([switch]$Facts)
$ErrorActionPreference = 'Stop'
$paper = $PSScriptRoot
if ($Facts) {
    Push-Location (Split-Path $paper)
    try { uv run python paper/tex_facts.py; if ($LASTEXITCODE) { throw 'tex_facts.py failed' } } finally { Pop-Location }
}
$tectonic = (Get-Command tectonic -ErrorAction SilentlyContinue)?.Source
if (-not $tectonic) { $tectonic = Join-Path $HOME 'tools\tectonic\tectonic.exe' }
if (-not (Test-Path $tectonic)) { throw "Tectonic not found. Download it from https://github.com/tectonic-typesetting/tectonic/releases into $HOME\tools\tectonic\" }
$build = Join-Path $paper 'build'
New-Item -ItemType Directory -Force $build, (Join-Path $paper 'out') | Out-Null
& $tectonic -X compile (Join-Path $paper 'report.tex') --outdir $build --keep-logs
if ($LASTEXITCODE) { throw 'Tectonic failed; see paper/build/report.log' }
Copy-Item (Join-Path $build 'report.pdf') (Join-Path $paper 'out\Technical-Report.pdf') -Force
$bad = Select-String -Path (Join-Path $build 'report.log') -Pattern 'Overfull|undefined|Unknown fact'
if ($bad) { $bad | ForEach-Object { Write-Warning $_.Line } }
"$paper\out\Technical-Report.pdf"
