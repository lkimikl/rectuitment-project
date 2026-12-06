param(
  [string]$Image = 'recruitment-mvp:local',
  [string]$Context = 'docker-desktop'
)
$ErrorActionPreference = 'Stop'
if ($Image -notmatch '^recruitment-mvp:[A-Za-z0-9_.-]+$') {
  throw 'Укажите локальный образ recruitment-mvp:<tag>.'
}
if ($Context -ne 'docker-desktop' -and $Context -notlike 'kind-*') {
  throw 'Поддерживаются локальные контексты docker-desktop и kind-*'
}

function Invoke-Kube {
  $result = & kubectl --context $Context @args
  if ($LASTEXITCODE -ne 0) { throw "kubectl: $($args -join ' ')" }
  $result
}

$root = Split-Path -Parent $PSScriptRoot
Invoke-Kube get nodes
& docker image inspect $Image --format '{{.Id}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Локальный образ $Image отсутствует." }
if ($Context -like 'kind-*') {
  & kind load docker-image $Image --name ($Context.Substring(5))
  if ($LASTEXITCODE -ne 0) { throw 'Не удалось загрузить образ в kind.' }
}
Invoke-Kube apply -f (Join-Path $root 'infra/namespace.yaml')
$secret = Invoke-Kube -n recruitment get secret recruitment-secrets --ignore-not-found -o name
if (-not $secret) {
  $mongo = [guid]::NewGuid().ToString('N')
  $session = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
  $internal = [guid]::NewGuid().ToString('N')
  $password = $env:DEMO_PASSWORD
  if (-not $password) { $password = 'recruit-demo' }
  Invoke-Kube -n recruitment create secret generic recruitment-secrets `
    "--from-literal=DEMO_PASSWORD=$password" `
    "--from-literal=MONGO_PASSWORD=$mongo" `
    "--from-literal=MONGO_URI=mongodb://recruit:$mongo@mongo:27017/?authSource=admin" `
    "--from-literal=SESSION_SECRET=$session" `
    "--from-literal=INTERNAL_TOKEN=$internal"
}

# Apply the requested image in the same manifest update as the workloads.
$manifests = @(& kubectl kustomize (Join-Path $root 'infra'))
if ($LASTEXITCODE -ne 0) { throw 'Не удалось обработать Kustomize.' }
$manifests = ($manifests -join "`n").Replace('image: recruitment-mvp:local', "image: $Image")
$manifests | & kubectl --context $Context apply -f -
if ($LASTEXITCODE -ne 0) { throw 'Не удалось применить манифесты.' }

Invoke-Kube -n recruitment rollout status statefulset/mongo --timeout=240s
foreach ($service in @('gateway','resumes','vacancies','applications')) {
  Invoke-Kube -n recruitment rollout status "deployment/$service" --timeout=180s
}
Invoke-Kube -n recruitment get 'pods,svc,pvc'
