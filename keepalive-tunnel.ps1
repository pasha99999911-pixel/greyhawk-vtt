param(
  [string]$Url = "https://wild-river-4a122acf.tunnl.gg/api/health",
  [int]$IntervalMinutes = 25
)

$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Global\GreyhawkTunnlKeepalive", [ref]$createdNew)
if (-not $createdNew) {
  Write-Output "Keepalive is already running."
  exit 0
}

try {
  Write-Output "[$(Get-Date -Format 'HH:mm:ss')] Keepalive started for $Url (every $IntervalMinutes min)"
  while ($true) {
    try {
      $resp = Invoke-WebRequest -Uri $Url -Headers @{ "tunnl-skip-browser-warning" = "1" } -UseBasicParsing -TimeoutSec 15
      Write-Output "[$(Get-Date -Format 'HH:mm:ss')] PING OK ($($resp.StatusCode))"
    } catch {
      Write-Output "[$(Get-Date -Format 'HH:mm:ss')] PING WARN: $($_.Exception.Message)"
    }
    Start-Sleep -Seconds ($IntervalMinutes * 60)
  }
} finally {
  $mutex.ReleaseMutex() | Out-Null
  $mutex.Dispose()
}
