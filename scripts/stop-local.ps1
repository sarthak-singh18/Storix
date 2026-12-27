$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidFile = Join-Path $projectRoot '.local-cluster/processes.json'
if (-not (Test-Path -LiteralPath $pidFile)) { Write-Output 'No managed local cluster is recorded.'; exit 0 }
$records = Get-Content -Raw -LiteralPath $pidFile | ConvertFrom-Json
foreach ($record in $records) {
    $managed = Get-Process -Id $record.id -ErrorAction SilentlyContinue
    if ($managed -and $managed.StartTime.ToUniversalTime().Ticks -eq ([datetime]$record.started).ToUniversalTime().Ticks) {
        Stop-Process -Id $managed.Id
        $managed.WaitForExit(10000) | Out-Null
        Write-Output "Stopped $($record.name)."
    }
}
Remove-Item -LiteralPath $pidFile
Write-Output 'Cluster stopped. All object data and metadata are preserved.'
