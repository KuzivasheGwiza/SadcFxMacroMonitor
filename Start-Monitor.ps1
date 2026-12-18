# Launch the two local services with Windows authentication unless a connection was supplied.
param([int]$Port = 8086)
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
$priorConnection = $env:ConnectionStrings__Warehouse
$workerProcess = $null
try {
    $listener = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($Port -in $listener.Port) { throw "Port $Port is already in use. Choose another with -Port." }
    if (-not $priorConnection) {
        $env:ConnectionStrings__Warehouse = 'Server=localhost;Database=SadcFxMacroDwh;Integrated Security=true;Encrypt=True;TrustServerCertificate=true'
    }
    dotnet build SadcFxMacroMonitor.sln --nologo
    if ($LASTEXITCODE -ne 0) { throw 'Solution build failed.' }
    $workerPath = Join-Path $PSScriptRoot 'src/SadcFx.EtlWorker/bin/Debug/net10.0/SadcFx.EtlWorker.exe'
    $workerProcess = Start-Process -FilePath $workerPath -WorkingDirectory (Split-Path $workerPath) -PassThru -WindowStyle Hidden
    Write-Host "SADC FX dashboard: http://localhost:$Port/  (Ctrl+C to stop)"
    dotnet run --no-build --project src/SadcFx.AnalyticsApi --urls "http://localhost:$Port"
} finally {
    if ($workerProcess -and -not $workerProcess.HasExited) { Stop-Process -InputObject $workerProcess }
    $env:ConnectionStrings__Warehouse = $priorConnection
    Pop-Location
}
