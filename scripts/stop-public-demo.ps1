$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidFile = Join-Path $projectRoot '.local-cluster/public-demo/processes.json'
if (-not (Test-Path -LiteralPath $pidFile)) { Write-Output 'No public demo is recorded.'; exit 0 }
$records = Get-Content -Raw -LiteralPath $pidFile | ConvertFrom-Json
foreach ($record in @($records | Where-Object name -eq 'tunnel') + @($records | Where-Object name -ne 'tunnel')) {
    $process = Get-Process -Id $record.id -ErrorAction SilentlyContinue
    if ($process -and $process.StartTime.ToUniversalTime().Ticks -eq ([datetime]$record.started).ToUniversalTime().Ticks) { Stop-Process -Id $process.Id; $process.WaitForExit(10000) | Out-Null; Write-Output "Stopped public demo $($record.name)." }
}
Remove-Item -LiteralPath $pidFile
Write-Output 'Public demo stopped. The Vercel frontend remains deployed; API access is offline until a new tunnel is configured.'
