# Exports a .docx (Word) or .pptx (PowerPoint) to PDF with the installed Microsoft Office.
# Usage: pwsh paper/render.ps1 paper/out/Presentation.pptx   (the report is LaTeX now: paper/build.ps1)
param([Parameter(Mandatory)][string]$Path)
$file = (Resolve-Path $Path).Path
$pdf = [IO.Path]::ChangeExtension($file, '.pdf')
if ($file -like '*.docx') {
    $word = New-Object -ComObject Word.Application; $word.Visible = $false
    try {
        $doc = $word.Documents.Open($file, $false, $true)
        $doc.ExportAsFixedFormat($pdf, 17); $doc.Close($false)
    } finally { $word.Quit() }
} else {
    $ppt = New-Object -ComObject PowerPoint.Application
    try { $pres = $ppt.Presentations.Open($file, $true, $false, $false); $pres.SaveAs($pdf, 32); $pres.Close() } finally { $ppt.Quit() }
}
$pdf
