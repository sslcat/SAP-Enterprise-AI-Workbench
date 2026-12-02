param([ValidateSet('full', 'stateless')][string]$Variant = 'full')
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$mbtCommand = if ($env:MBT_BIN) { $env:MBT_BIN } else { (Get-Command mbt -ErrorAction Stop).Source }
if (-not (Test-Path -LiteralPath $mbtCommand)) { throw 'Install official SAP Cloud MTA Build Tool and set MBT_BIN to its executable path' }
$isStateless = $Variant -eq 'stateless'
$stage = Join-Path $projectRoot $(if ($isStateless) { '.mta-assemble-stateless' } else { '.mta-assemble' })
$absoluteStage = [System.IO.Path]::GetFullPath($stage)
if (-not $absoluteStage.StartsWith($projectRoot + [System.IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Staging path escaped the project directory'
}
if (Test-Path -LiteralPath $absoluteStage) { Remove-Item -LiteralPath $absoluteStage -Recurse -Force }
New-Item -ItemType Directory -Path $absoluteStage | Out-Null
Push-Location $projectRoot
try {
  $descriptor = if ($isStateless) { 'mta.stateless.yaml' } else { 'mta.yaml' }
  & $mbtCommand mtad-gen -p cf -f $descriptor -t $absoluteStage
  if ($LASTEXITCODE -ne 0) { throw 'MTAD generation failed' }
  $srvModule = if ($isStateless) { 'sap-enterprise-ai-workbench-demo-srv' } else { 'sap-enterprise-ai-workbench-srv' }
  $routerModule = if ($isStateless) { 'sap-enterprise-ai-workbench-demo-router' } else { 'sap-enterprise-ai-workbench-router' }
  Copy-Item -LiteralPath 'gen\srv' -Destination (Join-Path $absoluteStage $srvModule) -Recurse
  if (-not $isStateless) { Copy-Item -LiteralPath 'gen\db' -Destination (Join-Path $absoluteStage 'sap-enterprise-ai-workbench-db-deployer') -Recurse }
  $routerStage = Join-Path $absoluteStage $routerModule
  New-Item -ItemType Directory -Path $routerStage | Out-Null
  Copy-Item -LiteralPath 'app\router\package.json', 'app\router\package-lock.json', 'app\router\xs-app.json' -Destination $routerStage
  Copy-Item -LiteralPath 'app\router\resources' -Destination (Join-Path $routerStage 'resources') -Recurse
  $securityFile = if ($isStateless) { 'xs-security.stateless.json' } else { 'xs-security.json' }
  Copy-Item -LiteralPath $securityFile -Destination $absoluteStage
  $archiveName = if ($isStateless) { 'sap-enterprise-ai-workbench-stateless.mtar' } else { 'sap-enterprise-ai-workbench.mtar' }
  & $mbtCommand assemble -s $absoluteStage -f mtad.yaml -t (Join-Path $projectRoot 'mta_archives') -m $archiveName
  if ($LASTEXITCODE -ne 0) { throw 'MTA assembly failed' }
}
finally { Pop-Location }
