# Start the local voice assistant: speech.cpp on the NVIDIA GPU, then the Kokoro page.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Python = Join-Path $Root ".venv\Scripts\python.exe"
$Speech = Join-Path $env:LOCALAPPDATA "Programs\speech.cpp\current\speech.exe"

if (-not (Test-Path $Python)) {
    throw "Python environment is missing. From this folder run: python -m venv .venv; .\.venv\Scripts\python.exe -m pip install fastapi uvicorn python-multipart httpx"
}
if (-not (Test-Path $Speech)) {
    throw "speech.cpp is not installed at $Speech"
}

function Get-NvidiaDevice {
    $lines = & $Speech devices
    foreach ($line in $lines) {
        if ($line -match "NVIDIA") {
            return ($line -split "\s+")[0]
        }
    }
    throw "No NVIDIA device was listed by speech.cpp."
}

function Test-Speech {
    try {
        $response = Invoke-WebRequest -Uri "http://127.0.0.1:8091/health" -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200
    } catch {
        return $false
    }
}

if (-not (Test-Speech)) {
    $device = Get-NvidiaDevice
    Write-Host "Starting speech.cpp on $device"
    Start-Process -FilePath $Speech -ArgumentList @(
        "serve", "qwen3-tts-1.7b", "qwen3-asr-1.7b", "silero-vad",
        "--host", "127.0.0.1", "--port", "8091",
        "--device", $device,
        "--voice", "ryan", "--language", "en", "--asr.language", "en"
    ) -WindowStyle Minimized
    $ready = $false
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Seconds 1
        if (Test-Speech) { $ready = $true; break }
    }
    if (-not $ready) { throw "speech.cpp did not become ready on port 8091." }
}

Write-Host "Kokoro is at http://127.0.0.1:8787"
Set-Location $Root
& $Python -m uvicorn assistant.server:app --host 127.0.0.1 --port 8787
