$ErrorActionPreference = "Stop"

# Root of the repo (this script lives in /scripts)
$RootDir = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RootDir "backend"
$ApiDir = Join-Path $BackendDir "api"
$FrontendDir = Join-Path $RootDir "frontend/my-react-app"

# Load simple key=value pairs from backend/api/.env into the current env
$EnvFile = Join-Path $ApiDir ".env"
if (Test-Path $EnvFile) {
  foreach ($line in Get-Content $EnvFile) {
    if ($line -match '^\s*#' -or $line -notmatch '=') { continue }
    $parts = $line -split '=', 2
    if ($parts.Count -eq 2) {
      $key = $parts[0].Trim()
      $val = $parts[1].Trim()
      if (-not [string]::IsNullOrWhiteSpace($key) -and -not (Get-Item -Path env:$key -ErrorAction SilentlyContinue)) {
        Set-Item -Path env:$key -Value $val
      }
    }
  }
}
if (-not $env:ALLOWED_ORIGINS) { $env:ALLOWED_ORIGINS = "http://localhost:3000" }

# Prefer local venv Python if it exists
$PythonExe = Join-Path $BackendDir ".venv/Scripts/python.exe"
if (-not (Test-Path $PythonExe)) { $PythonExe = "python" }

# Pick the best PowerShell host to spawn windows with logs (works on PS5+)
$PsHost = $null
$cmdPwsh = Get-Command pwsh -ErrorAction SilentlyContinue
if ($cmdPwsh) { $PsHost = $cmdPwsh.Source }
if (-not $PsHost) { $PsHost = (Get-Command powershell).Source }

function Start-ServiceWindow {
  param(
    [string]$Name,
    [string]$Workdir,
    [string]$Command
  )
  Write-Host "Starting $Name ..." -ForegroundColor Cyan
  $args = @(
    "-NoExit"
    "-Command"
    "Write-Host '[$Name]' -ForegroundColor Yellow; Set-Location `"$Workdir`"; $Command"
  )
  Start-Process -FilePath $PsHost -ArgumentList $args | Out-Null
}

# FastAPI (face verification) on http://localhost:8000
Start-ServiceWindow -Name "FastAPI :8000" -Workdir $BackendDir -Command `
  "& `"$PythonExe`" -m uvicorn main:app --host 0.0.0.0 --port 8000"

# PHP API (admin + uploads) on http://localhost:3002
Start-ServiceWindow -Name "PHP API :3002" -Workdir $RootDir -Command `
  "& php -S localhost:3002 -t `"$ApiDir`" `"$ApiDir/index.php`""

# React app on http://localhost:3000
Start-ServiceWindow -Name "React UI :3000" -Workdir $FrontendDir -Command `
  "npm start"

Write-Host "`nLaunched FastAPI (8000), PHP API (3002), and React UI (3000) in separate windows." -ForegroundColor Green
Write-Host "Stop them with Ctrl+C in each window when you are done." -ForegroundColor Green
