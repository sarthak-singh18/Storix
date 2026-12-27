param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $projectRoot
$runtimeDir = Join-Path $projectRoot '.local-cluster/public-demo'
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
$pidFile = Join-Path $runtimeDir 'processes.json'
if (Test-Path -LiteralPath $pidFile) { throw 'Stop the existing public demo with scripts/stop-public-demo.ps1 first.' }
$tunnelBinary = Join-Path $projectRoot '.local-cluster/tools/cloudflared.exe'
if (-not (Test-Path -LiteralPath $tunnelBinary)) { throw 'Install the official cloudflared Windows executable at .local-cluster/tools/cloudflared.exe first.' }
foreach ($port in @(8180,8191,8192,8193,8194)) { if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Demo port $port is already in use." } }
if (-not $SkipBuild) { & .\mvnw.cmd -q -DskipTests package; if ($LASTEXITCODE -ne 0) { throw 'Java build failed.' } }
$jar = (Get-ChildItem -LiteralPath (Join-Path $projectRoot 'target') -Filter '*.jar' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
if (-not $jar) { throw 'Build the Java artifact first.' }
$runtimeJar = Join-Path $runtimeDir 'storix-runtime.jar'
Copy-Item -LiteralPath $jar -Destination $runtimeJar -Force
$settings = (& java -XshowSettings:properties -version 2>&1 | Out-String)
$javaHomePath = [regex]::Match($settings, '(?m)^\s*java\.home\s*=\s*(.+)$').Groups[1].Value.Trim()
$javaBinary = Join-Path $javaHomePath 'bin/java.exe'
if (-not (Test-Path -LiteralPath $javaBinary)) { throw 'Unable to resolve the Java executable.' }
function New-DemoSecret([int]$count) { return [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes($count)).TrimEnd('=').Replace('+','-').Replace('/','_') }
$adminPassword = New-DemoSecret 32
$viewerPassword = New-DemoSecret 18
$clusterToken = New-DemoSecret 48
$credentialsPath = Join-Path $runtimeDir 'credentials.json'
@{ adminUser='admin'; adminPassword=$adminPassword; viewerUser='viewer'; viewerPassword=$viewerPassword } | ConvertTo-Json | Set-Content -LiteralPath $credentialsPath
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
& icacls.exe $credentialsPath /inheritance:r /grant:r ('*' + $identity.Value + ':(F)') | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Unable to restrict the generated credentials file to this Windows user.' }
$previous = @{}
$values = @{ STORIX_ADMIN_USER='admin'; STORIX_ADMIN_PASSWORD=$adminPassword; STORIX_VIEWER_PASSWORD=$viewerPassword; STORIX_CLUSTER_TOKEN=$clusterToken }
foreach ($name in $values.Keys) { $previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process'); [Environment]::SetEnvironmentVariable($name,$values[$name],'Process') }
$records = @()
function Add-ManagedProcess([string]$name,[string]$executable,[array]$arguments) {
    $process = Start-Process -FilePath $executable -ArgumentList $arguments -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir "$name.log") -RedirectStandardError (Join-Path $runtimeDir "$name.err.log") -PassThru
    return @{ id=$process.Id; name=$name; started=$process.StartTime.ToUniversalTime().ToString('o') }
}
try {
    foreach ($index in 1..4) {
        $nodeId = 'stx-{0:00}' -f $index
        $nodeDir = Join-Path $runtimeDir "data/$nodeId"
        $records += Add-ManagedProcess $nodeId $javaBinary @('-Xms24m','-Xmx160m','-jar',"`"$runtimeJar`"",'--spring.profiles.active=node,production','--server.address=127.0.0.1',"--server.port=$(8190+$index)","--storix.node-id=$nodeId","--storix.node-dir=`"$nodeDir`"",'--storix.node-capacity=104857600')
    }
    $dbPath = (Join-Path $runtimeDir 'data/metadata').Replace('\','/')
    $records += Add-ManagedProcess 'control-plane' $javaBinary @('-Xms32m','-Xmx256m','-jar',"`"$runtimeJar`"",'--spring.profiles.active=production','--server.address=127.0.0.1','--server.port=8180',"--spring.datasource.url=`"jdbc:h2:file:$dbPath;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE`"",'--spring.datasource.username=sa','--spring.datasource.password=','--storix.nodes=stx-01=http://localhost:8191,stx-02=http://localhost:8192,stx-03=http://localhost:8193,stx-04=http://localhost:8194')
    ConvertTo-Json -InputObject @($records) | Set-Content -LiteralPath $pidFile
    Write-Output 'Started an isolated production-profile demo cluster on ports 8180 and 8191-8194.'
    $client = [System.Net.Http.HttpClient]::new()
    $client.Timeout = [TimeSpan]::FromSeconds(2)
    $timer = [System.Diagnostics.Stopwatch]::StartNew()
    $ready = $false
    try {
        while ($timer.Elapsed.TotalSeconds -lt 150) {
            try { $topology = $client.GetStringAsync('http://127.0.0.1:8180/api/v1/public/topology').GetAwaiter().GetResult() | ConvertFrom-Json; if (@($topology.nodes | Where-Object { $_.state -in @('HEALTHY','RECOVERING') }).Count -eq 4) { $ready=$true; break } } catch {}
            Start-Sleep -Seconds 1
        }
    } finally { $client.Dispose() }
    if (-not $ready) { throw 'The demo cluster did not become ready. Inspect .local-cluster/public-demo logs.' }
    $records += Add-ManagedProcess 'tunnel' $tunnelBinary @('tunnel','--url','http://127.0.0.1:8180','--protocol','http2','--no-autoupdate')
    ConvertTo-Json -InputObject @($records) | Set-Content -LiteralPath $pidFile
    $timer.Restart()
    $origin = $null
    while ($timer.Elapsed.TotalSeconds -lt 75) {
        foreach ($log in @('tunnel.log','tunnel.err.log')) {
            $path = Join-Path $runtimeDir $log
            if (Test-Path -LiteralPath $path) { $logText = [string](Get-Content -Raw -LiteralPath $path); $match = [regex]::Match($logText, 'https://[a-z0-9-]+\.trycloudflare\.com'); if ($match.Success) { $origin=$match.Value; break } }
        }
        if ($origin) { break }
        Start-Sleep -Seconds 1
    }
    if (-not $origin) { throw 'The tunnel did not return a public HTTPS origin.' }
    Set-Content -LiteralPath (Join-Path $runtimeDir 'origin.txt') -Value $origin
    Write-Output "Temporary API origin: $origin"
    Write-Output "Private administrator and viewer credentials: $credentialsPath"
    Write-Output 'Keep this computer awake. Stop with scripts/stop-public-demo.ps1.'
} catch {
    foreach ($record in $records) { $process=Get-Process -Id $record.id -ErrorAction SilentlyContinue; if ($process -and $process.StartTime.ToUniversalTime().Ticks -eq ([datetime]$record.started).ToUniversalTime().Ticks) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue } }
    if (Test-Path -LiteralPath $pidFile) { Remove-Item -LiteralPath $pidFile }
    throw
} finally { foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name,$previous[$name],'Process') } }
