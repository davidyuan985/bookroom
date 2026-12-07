$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$KeyPath = Join-Path $RepoRoot ".local\keys\114.pem"
if (-not (Test-Path $KeyPath)) {
  Write-Error "Missing SSH key: $KeyPath"
  exit 1
}

Write-Host "Starting reverse SSH tunnel: 127.0.0.1:8326 (local dsh-gateway) -> 82.157.54.32:8326"
Write-Host "Press Ctrl+C to stop."

while ($true) {
  ssh -i $KeyPath `
    -N `
    -R 127.0.0.1:8326:127.0.0.1:8326 `
    -o StrictHostKeyChecking=no `
    -o ServerAliveInterval=15 `
    -o ServerAliveCountMax=3 `
    -o ExitOnForwardFailure=yes `
    ubuntu@82.157.54.32

  Write-Warning "Tunnel disconnected (exit=$LASTEXITCODE); reconnecting in 5 seconds..."
  Start-Sleep -Seconds 5
}
