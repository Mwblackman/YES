param(
  [switch]$Restart
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$apiDir = Join-Path $root "apps\api"
$webDir = Join-Path $root "apps\web"
$logDir = Join-Path $root "logs"

if (!(Test-Path $logDir)) {
  New-Item -ItemType Directory -Path $logDir | Out-Null
}

Set-Location $apiDir

if (!(Test-Path ".venv")) {
  py -3.12 -m venv .venv
}

& ".\.venv\Scripts\python.exe" -m pip install -q -r requirements.txt

$apiEnvPath = Join-Path $apiDir ".env"
if (Test-Path $apiEnvPath) {
  Get-Content $apiEnvPath | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $parts = $line.Split("=", 2)
      $name = $parts[0].Trim()
      $value = $parts[1].Trim()
      [System.Environment]::SetEnvironmentVariable($name, $value, "Process")
    }
  }
}

$apiListening = Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue
if ($Restart -and $apiListening) {
  $apiPids = $apiListening | Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($apiProcId in $apiPids) {
    Stop-Process -Id $apiProcId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Seconds 1
  $apiListening = $null
}
if (-not $apiListening) {
  Start-Process -FilePath ".\.venv\Scripts\python.exe" `
    -ArgumentList "-m uvicorn app.main:app --host 0.0.0.0 --port 8000" `
    -WorkingDirectory $apiDir `
    -RedirectStandardOutput (Join-Path $logDir "api.out.log") `
    -RedirectStandardError (Join-Path $logDir "api.err.log") | Out-Null
}

Set-Location $webDir

if (!(Test-Path ".env.local")) {
  Copy-Item ".env.example" ".env.local"
}

if (!(Test-Path "node_modules")) {
  npm install
}

$webListening = Get-NetTCPConnection -State Listen -LocalPort 3000 -ErrorAction SilentlyContinue
if ($Restart -and $webListening) {
  $webPids = $webListening | Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($webProcId in $webPids) {
    Stop-Process -Id $webProcId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Seconds 1
  $webListening = $null
}
if (-not $webListening) {
  Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run dev" `
    -WorkingDirectory $webDir `
    -RedirectStandardOutput (Join-Path $logDir "web.out.log") `
    -RedirectStandardError (Join-Path $logDir "web.err.log") | Out-Null
}

Start-Sleep -Seconds 2
Start-Process "http://localhost:3000"

Write-Host "YES dashboard started."
Write-Host "Web: http://localhost:3000"
Write-Host "API: http://localhost:8000"
