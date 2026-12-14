#requires -Version 5.1
<#
.SYNOPSIS
  One-click launcher for HAMMOND'S ARENA v4 (3D WebGL Physics Wrecking-Ball Game).
  Serves dist/ on http://127.0.0.1:4174 (or 0.0.0.0:4174 with -WithPartyServer) and opens the default browser.
  Pass -WithPartyServer to also start the LAN / Tailscale Multiplayer Party Server on ws://0.0.0.0:4176.
#>
param(
    [switch]$WithPartyServer,
    [int]$Port = 4174,
    [int]$PartyPort = 4176
)

$ErrorActionPreference = 'Stop'
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Url = "http://127.0.0.1:$Port"

Set-Location $ProjectDir

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  HAMMOND'S ARENA v4 — 3D Grapple, Bosses & LAN Party" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js was not found in PATH. Please install Node.js 18+ and try again."
    exit 1
}

if (-not (Test-Path (Join-Path $ProjectDir "node_modules"))) {
    Write-Host "[1/3] Installing dependencies..." -ForegroundColor Yellow
    & npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Error "npm install failed with exit code $LASTEXITCODE"
        exit $LASTEXITCODE
    }
}

$DistIndex = Join-Path $ProjectDir "dist\index.html"
if (-not (Test-Path $DistIndex)) {
    Write-Host "[2/3] Building production bundle..." -ForegroundColor Yellow
    & npm run build
    if ($LASTEXITCODE -ne 0) {
        Write-Error "npm run build failed with exit code $LASTEXITCODE"
        exit $LASTEXITCODE
    }
}

$PartyProcess = $null
if ($WithPartyServer) {
    $PartyScript = Join-Path $ProjectDir "party-server\server.mjs"
    if (-not (Test-Path $PartyScript)) {
        Write-Error "Party server script not found at $PartyScript"
        exit 1
    }
    Write-Host "[+] Starting LAN / Tailscale Party WebSocket Server on ws://0.0.0.0:$PartyPort ..." -ForegroundColor Magenta
    $env:PORT = "$PartyPort"
    $env:HOST = "0.0.0.0"
    $PartyProcess = Start-Process -FilePath "node" -ArgumentList "`"$PartyScript`"" -WorkingDirectory $ProjectDir -PassThru -NoNewWindow
    Write-Host "    Local URL: ws://127.0.0.1:$PartyPort  (Share your LAN / Tailscale IP + Room Code!)" -ForegroundColor Cyan
}

$PreviewHost = if ($WithPartyServer) { "0.0.0.0" } else { "127.0.0.1" }
Write-Host "[3/3] Starting HAMMOND'S ARENA server on http://${PreviewHost}:${Port} (local: $Url) ..." -ForegroundColor Green
if ($WithPartyServer) {
    Write-Host "      LAN / Tailscale peers can load http://<your-lan-or-tailscale-ip>:$Port" -ForegroundColor Cyan
}
Write-Host "      Press Ctrl+C in this window to stop." -ForegroundColor DarkGray

# Launch browser shortly after preview server binds
$OpenJob = Start-Job -ScriptBlock {
    param($TargetUrl)
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 350
        try {
            $resp = Invoke-WebRequest -Uri $TargetUrl -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) {
                Start-Process $TargetUrl
                break
            }
        } catch {
            # Server still starting
        }
    }
} -ArgumentList $Url

try {
    & npx vite preview --host $PreviewHost --port $Port --strictPort
} finally {
    if ($OpenJob) {
        Stop-Job -Job $OpenJob -ErrorAction SilentlyContinue
        Remove-Job -Job $OpenJob -Force -ErrorAction SilentlyContinue
    }
    if ($PartyProcess -and -not $PartyProcess.HasExited) {
        Write-Host "Stopping LAN Party Server (PID $($PartyProcess.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $PartyProcess.Id -Force -ErrorAction SilentlyContinue
    }
}
