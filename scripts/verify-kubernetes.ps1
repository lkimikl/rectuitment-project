param([Parameter(Mandatory)][string]$Context)
$ErrorActionPreference = 'Stop'
if ($Context -ne 'docker-desktop' -and $Context -notmatch '^kind-[a-z0-9-]+$') {
  throw 'Укажите docker-desktop или kind-<имя>.'
}

$port = 18081
$info = [Diagnostics.ProcessStartInfo]::new('kubectl')
$info.UseShellExecute = $false
$info.CreateNoWindow = $true
foreach ($argument in @('--context', $Context, '-n', 'recruitment', 'port-forward', 'svc/gateway', "${port}:8080", '--address', '127.0.0.1')) {
  $info.ArgumentList.Add($argument)
}
$forward = [Diagnostics.Process]::Start($info)
try {
  $env:BASE_URL = "http://127.0.0.1:$port"
  $ready = $false
  for ($attempt = 0; $attempt -lt 40 -and -not $forward.HasExited; $attempt++) {
    try {
      $null = Invoke-RestMethod "$env:BASE_URL/healthz" -TimeoutSec 2
      $ready = $true
      break
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if (-not $ready) { throw 'Порт API Gateway в Kubernetes не стал доступен.' }
  & node (Join-Path $PSScriptRoot 'smoke.mjs')
  if ($LASTEXITCODE -ne 0) { throw "Сквозной тест в Kubernetes завершился с кодом $LASTEXITCODE." }
} finally {
  if (-not $forward.HasExited) { $forward.Kill() }
  $forward.Dispose()
}
