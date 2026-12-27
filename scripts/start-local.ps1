param([switch]$SkipBuild, [ValidateRange(3,12)][int]$NodeCount = 4)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $projectRoot
$javaSettings = (& java -XshowSettings:properties -version 2>&1 | Out-String)
$javaHomePath = [regex]::Match($javaSettings, '(?m)^\s*java\.home\s*=\s*(.+)$').Groups[1].Value.Trim()
$javaBinary = Join-Path $javaHomePath 'bin/java.exe'
if (-not (Test-Path -LiteralPath $javaBinary)) { throw 'Unable to resolve the actual Java executable. Install Java 21 or newer.' }
$runtimeDir = Join-Path $projectRoot '.local-cluster'
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
$pidFile = Join-Path $runtimeDir 'processes.json'
if (Test-Path -LiteralPath $pidFile) { throw 'A local cluster is already recorded. Run scripts/stop-local.ps1 first.' }
if (-not $SkipBuild) {
    Push-Location frontend
    try { & npm.cmd ci; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }; & npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' } } finally { Pop-Location }
    & .\mvnw.cmd -q -DskipTests package
    if ($LASTEXITCODE -ne 0) { throw 'Java build failed' }
}
$jar = (Get-ChildItem -LiteralPath (Join-Path $projectRoot 'target') -Filter '*.jar' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (-not $jar) { throw 'Build the Java artifact first.' }
$runtimeJar = Join-Path $runtimeDir 'storix-runtime.jar'
Copy-Item -LiteralPath $jar -Destination $runtimeJar -Force
$ports = @(8080) + @(1..$NodeCount | ForEach-Object { 8090 + $_ })
foreach ($port in $ports) { if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is already in use." } }
$processRecords = @()
try {
    foreach ($index in 1..$NodeCount) {
        $id = 'stx-{0:00}' -f $index
        $port = 8090 + $index
        $dir = Join-Path $projectRoot "data/$id"
        $arguments = @('-Xms32m', '-Xmx192m', '-jar', "`"$runtimeJar`"", '--server.address=127.0.0.1', '--spring.profiles.active=node', "--server.port=$port", "--storix.node-id=$id", "--storix.node-dir=`"$dir`"")
        $process = Start-Process -FilePath $javaBinary -ArgumentList $arguments -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir "$id.log") -RedirectStandardError (Join-Path $runtimeDir "$id.err.log") -PassThru
        $processRecords += @{ id = $process.Id; name = $id; started = $process.StartTime.ToUniversalTime().ToString('o') }
    }
    $seeds = (1..$NodeCount | ForEach-Object { 'stx-{0:00}=http://localhost:{1}' -f $_, (8090 + $_) }) -join ','
    $arguments = @('-Xms64m', '-Xmx384m', '-jar', "`"$runtimeJar`"", '--server.address=127.0.0.1', '--server.port=8080', "--storix.nodes=$seeds")
    $process = Start-Process -FilePath $javaBinary -ArgumentList $arguments -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir 'control-plane.log') -RedirectStandardError (Join-Path $runtimeDir 'control-plane.err.log') -PassThru
    $processRecords += @{ id = $process.Id; name = 'control-plane'; started = $process.StartTime.ToUniversalTime().ToString('o') }
    ConvertTo-Json -InputObject @($processRecords) | Set-Content -LiteralPath $pidFile
    Write-Output "Started $NodeCount independent storage nodes and the Java control plane. Waiting for health..."
    $ready = $false
    $lastHealthError = 'No response received'
    $httpHandler = [System.Net.Http.HttpClientHandler]::new()
    $httpHandler.UseProxy = $false
    $healthClient = [System.Net.Http.HttpClient]::new($httpHandler)
    $healthClient.Timeout = [TimeSpan]::FromSeconds(2)
    $startupTimer = [System.Diagnostics.Stopwatch]::StartNew()
    try {
        while ($startupTimer.Elapsed.TotalSeconds -lt 120) {
            try {
                $healthBody = $healthClient.GetStringAsync('http://127.0.0.1:8080/actuator/health').GetAwaiter().GetResult()
                $healthResponse = $healthBody | ConvertFrom-Json
                if ($healthResponse.status -eq 'UP') { $ready = $true; break }
                $lastHealthError = "Health status: $($healthResponse.status)"
            } catch { $lastHealthError = $_.Exception.Message }
            Start-Sleep -Seconds 1
        }
    } finally { $healthClient.Dispose() }
    if (-not $ready) {
        throw "Control plane did not become healthy: $lastHealthError. Inspect $runtimeDir logs."
    }
    Write-Output 'Storix: http://localhost:8080 — admin / storix-local-admin (unless overridden)'
    Write-Output 'Stop using .\scripts\stop-local.ps1. Files and metadata are preserved.'
} catch {
    foreach ($record in $processRecords) {
        $managed = Get-Process -Id $record.id -ErrorAction SilentlyContinue
        if ($managed -and $managed.StartTime.ToUniversalTime().Ticks -eq ([datetime]$record.started).ToUniversalTime().Ticks) { Stop-Process -Id $managed.Id -ErrorAction SilentlyContinue }
    }
    if (Test-Path -LiteralPath $pidFile) {
        $recorded = @(Get-Content -Raw -LiteralPath $pidFile | ConvertFrom-Json)
        if ($recorded.Count -gt 0 -and $processRecords.Count -gt 0 -and $recorded[0].id -eq $processRecords[0].id) { Remove-Item -LiteralPath $pidFile }
    }
    throw
}
