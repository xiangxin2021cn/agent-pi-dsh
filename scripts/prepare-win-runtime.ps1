param(
  [switch]$FullCopy,
  [switch]$Measure,
  [switch]$IncludeLicensedUniver,
  [string]$DshBuildReceipt,
  [string]$BimRuntimeSource = $env:AGENT_PI_BIM_RUNTIME_SOURCE,
  [switch]$BimLocalValidationOnly = ($env:AGENT_PI_BIM_LOCAL_ONLY -eq "1"),
  [string]$CadNativeCandidateSource
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Desktop = Join-Path $Root "apps\desktop"
$Runtime = Join-Path $Desktop "runtime"
$Dsh = Join-Path $Root "vendor\deepseek-harness"
$DshReceiptName = "DSH-BUILD-RECEIPT.json"
$DshRuntimeFilePolicy = Get-Content (Join-Path $Root "scripts\dsh-runtime-file-policy.json") -Raw | ConvertFrom-Json
# Reinstall target-platform production dependencies in staging, as portable CI
# does. The developer's node_modules is outside the source/build receipt.
$WindowsDshCopyExcludedDirectoryNames = @($DshRuntimeFilePolicy.excludedDirectoryNames)
if (-not $DshBuildReceipt) {
  $DshBuildReceipt = Join-Path $Root ".codex-temp\dsh-build\$DshReceiptName"
}
$NodeDir = Join-Path $Runtime "node"
$Product = Join-Path $Runtime "product"
& node (Join-Path $Root "scripts\verify-writing-dna-skill.mjs") $Root
if ($LASTEXITCODE -ne 0) { throw "Writing DNA source is missing or differs from its reviewed upstream pin" }
& node (Join-Path $Root "scripts\verify-project-plan-runtime.mjs") $Root
if ($LASTEXITCODE -ne 0) { throw "Project plan runtime is missing or stale; run scripts/build-project-plan.mjs" }
if ($CadNativeCandidateSource) {
  if ((Get-Content -LiteralPath (Join-Path $Root "package.json") -Raw | ConvertFrom-Json).agentPiProduct.edition -ne "mainline") { throw "Native CAD local acceptance is restricted to the mainline Windows product" }
  $CadNativeCandidateSource = (Resolve-Path -LiteralPath $CadNativeCandidateSource -ErrorAction Stop).Path
  & node (Join-Path $Root "scripts\cad-native-candidate.mjs") verify-source --root $Root --source $CadNativeCandidateSource
  if ($LASTEXITCODE -ne 0) { throw "Native CAD candidate source verification failed" }
} else {
  & node (Join-Path $Root "scripts\cad-host-clean-release.mjs") $Root
  if ($LASTEXITCODE -ne 0) { throw "CAD host decoder or its corresponding source is missing or stale" }
}
$IconSrc = Join-Path $Desktop "brand\app-logo.png"
if (-not (Test-Path $IconSrc)) { $IconSrc = Join-Path $Root "AgentPI-logo-2.png" }
$IconDest = Join-Path $Desktop "build\icon.png"

node (Join-Path $Root "scripts\apply-dsh-patches.mjs") $Dsh
if ($LASTEXITCODE -ne 0) { throw "Agent Pi DSH clean-kernel guard failed" }

New-Item -ItemType Directory -Force -Path $NodeDir, $Product, (Split-Path $IconDest) | Out-Null
$iconIco = Join-Path $Desktop "build\icon.ico"
if (Test-Path $iconIco) {
  Write-Host "Using existing $iconIco"
} else {
  $py = @(
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\python.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe")
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $py) { throw "Python not found and $iconIco is missing" }
  & $py (Join-Path $Root "scripts\make-brand-icons.py")
}
if (-not (Test-Path $iconIco) -and (Test-Path $IconSrc)) {
  Copy-Item -Force $IconSrc $IconDest
}

$node = (Get-Command node).Source
$nodeSrc = Split-Path $node
$requiredNode = (Get-Content -LiteralPath (Join-Path $Dsh "package.json") -Raw | ConvertFrom-Json).engines.node
$nodeVersion = & $node -p "process.versions.node"
& $node (Join-Path $nodeSrc "node_modules\npm\node_modules\semver\bin\semver.js") --range $requiredNode $nodeVersion | Out-Null
if ($LASTEXITCODE -ne 0) { throw "DSH requires Node.js $requiredNode, found $nodeVersion" }
$nodeDest = Join-Path $NodeDir "node.exe"
$nodeLicense = Join-Path $nodeSrc "LICENSE"
if (-not (Test-Path -LiteralPath $nodeLicense -PathType Leaf)) { throw "Official Node LICENSE is missing: $nodeLicense" }
$copied = $false
foreach ($attempt in 1..5) {
  try {
    Copy-Item -Force $node $nodeDest
    $copied = $true
    break
  } catch {
    Start-Sleep -Milliseconds (300 * $attempt)
  }
}
if (-not $copied) { throw "failed to copy node.exe into $nodeDest" }
Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $NodeDir "LICENSE") -Force
Get-ChildItem -LiteralPath $nodeSrc -Filter "*.dll" -ErrorAction SilentlyContinue |
  Copy-Item -Force -Destination $NodeDir
# Native Office bindings load the app-local CRT from the directory of node.exe.
foreach ($dll in @("msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll")) {
  Copy-Item -LiteralPath (Join-Path $Root "vendor\msvc-runtime-x64\$dll") -Destination $NodeDir -Force
}
Copy-Item -LiteralPath (Join-Path $Root "vendor\msvc-runtime-x64\MSVC-LICENSE.rtf") -Destination $NodeDir -Force

foreach ($name in @("corepack", "corepack.cmd", "pnpm", "pnpm.CMD", "pnpm.ps1", "npm", "npm.cmd", "npx", "npx.cmd")) {
  $shim = Join-Path $nodeSrc $name
  if (Test-Path $shim) { Copy-Item -Force $shim $NodeDir }
}
foreach ($manager in @("corepack", "npm", "pnpm")) {
  $managerSource = Join-Path $nodeSrc "node_modules\$manager"
  if (-not (Test-Path $managerSource)) { continue }
  $managerDest = Join-Path $NodeDir "node_modules\$manager"
  New-Item -ItemType Directory -Force -Path (Split-Path $managerDest) | Out-Null
  if (Test-Path $managerDest) { Remove-Item -Recurse -Force $managerDest }
  Copy-Item -Recurse -Force $managerSource $managerDest
}
$bundledNpmCli = Join-Path $NodeDir "node_modules\npm\bin\npm-cli.js"
if (-not (Test-Path $bundledNpmCli)) { throw "Bundled npm CLI is missing; plugin dependency repair requires npm" }
& $nodeDest $bundledNpmCli --version
if ($LASTEXITCODE -ne 0) { throw "Bundled npm CLI does not start" }
$bundledPnpmCli = Join-Path $NodeDir "node_modules\pnpm\bin\pnpm.cjs"
if (-not (Test-Path $bundledPnpmCli)) { throw "Bundled pnpm CLI is missing; native plugin management requires pnpm" }
$pnpmVersion = & $nodeDest $bundledPnpmCli --version
$expectedPnpm = (Get-Content (Join-Path $Dsh "package.json") -Raw | ConvertFrom-Json).packageManager
if ($LASTEXITCODE -ne 0 -or "pnpm@$pnpmVersion" -ne $expectedPnpm) { throw "Bundled pnpm differs from the official DSH packageManager pin" }
Write-Host "Bundled pnpm $pnpmVersion"

$productItems = @(
  "skills",
  "knowledge",
  "bundles",
  "packages",
  "scripts",
  "package.json",
  "LICENSE",
  "README.md",
  "THIRD_PARTY_NOTICES.md",
  "DSH_PIN",
  ".gitmodules",
  "vendor\dsh-super-injector",
  "vendor\dsh-router-standard",
  "vendor\dshmarket",
  "vendor\dsh-unlimited-effort",
  "vendor\anysearch-dsh",
  "vendor\README.md",
  "vendor\dsh-super-injector.pin",
  "vendor\dsh-router-standard.pin",
  "vendor\anysearch-dsh.pin"
  "vendor\core-plugins.pin.json"
)
if ($IncludeLicensedUniver) {
  # Explicit opt-in for an authorized build containing the official plugin.
  $productItems += @(
    "vendor\dsh-univer-office",
    "vendor\dsh-univer-office.pin"
  )
} else {
  # A preceding local Office-enabled build may have left installer-owned files.
  $vendorStage = [System.IO.Path]::GetFullPath((Join-Path $Product "vendor"))
  $officeStage = Join-Path $vendorStage "dsh-univer-office"
  $officeEntry = Get-Item -LiteralPath $officeStage -Force -ErrorAction SilentlyContinue
  if ($officeEntry) {
    $resolvedOffice = (Resolve-Path -LiteralPath $officeStage).Path
    if ($resolvedOffice -cne $officeStage -or ($officeEntry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      throw "Refusing to replace an unexpected Office directory in Windows staging"
    }
    Remove-Item -LiteralPath $resolvedOffice -Recurse -Force
  }
  $officePin = Join-Path $vendorStage "dsh-univer-office.pin"
  if (Test-Path -LiteralPath $officePin -PathType Leaf) { Remove-Item -LiteralPath $officePin -Force }
}
foreach ($item in $productItems) {
  $src = Join-Path $Root $item
  if (-not (Test-Path $src)) { continue }
  $dest = Join-Path $Product $item
  $parent = Split-Path $dest
  New-Item -ItemType Directory -Force -Path $parent | Out-Null
  if (Test-Path $dest) { Remove-Item -Recurse -Force $dest }
  if ((Get-Item $src) -is [System.IO.DirectoryInfo]) {
    # /XJ: node_modules junctions (injector / AnySearch peers) point
    # into this machine's DSH checkout; init-tender-profile rebuilds them on
    # the install machine, and following them here explodes the pnpm chain.
    robocopy $src $dest /E /XJ /NFL /NDL /NJH /NJS /NP /XD (Join-Path $Root "bundles\project-plan\target") (Join-Path $Root "bundles\tender-host\node_modules") (Join-Path $Root "packages\business-core\node_modules") /XF (Join-Path $Root "vendor\dshmarket\assets\demo-en.png") (Join-Path $Root "vendor\dshmarket\assets\demo-zh.png") | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy $item failed: $LASTEXITCODE" }
  } else {
    Copy-Item -Force $src $dest
  }
}

& node (Join-Path $Root "scripts\verify-project-plan-runtime.mjs") $Product
if ($LASTEXITCODE -ne 0) { throw "Staged project plan runtime verification failed" }
if (-not $CadNativeCandidateSource) {
  & node (Join-Path $Root "scripts\cad-host-clean-release.mjs") $Product
  if ($LASTEXITCODE -ne 0) { throw "Staged CAD host decoder verification failed" }
}

function Stage-ProjectNodeModules([string]$projectRelative, [string]$requiredPackage) {
  $stageProject = Join-Path $Product $projectRelative
  $stageModules = Join-Path $Product "$projectRelative\node_modules"
  if (Test-Path -LiteralPath $stageModules) { throw "Refusing to merge stale product dependencies: $stageModules" }
  $lock = Join-Path $stageProject "package-lock.json"
  $lockHash = (Get-FileHash -LiteralPath $lock -Algorithm SHA256).Hash
  & $nodeDest $bundledNpmCli --prefix $stageProject ci --omit=dev --ignore-scripts --no-audit --no-fund --registry https://registry.npmjs.org/
  if ($LASTEXITCODE -ne 0) { throw "Locked production dependency install failed: $projectRelative" }
  if ((Get-FileHash -LiteralPath $lock -Algorithm SHA256).Hash -ne $lockHash) { throw "Frozen product lock changed: $projectRelative" }
  if (-not (Test-Path -LiteralPath (Join-Path $stageModules "$requiredPackage\package.json"))) {
    throw "staged $projectRelative is missing $requiredPackage"
  }
}

# Source node_modules may retain a retired executable even after its manifest
# changes. Install these two complete prod closures only in the owned stage.
Stage-ProjectNodeModules "packages\business-core" "zod"
Stage-ProjectNodeModules "bundles\tender-host" "pdf-lib"
if ($CadNativeCandidateSource) {
  & $nodeDest (Join-Path $Root "scripts\cad-native-candidate.mjs") stage --root $Root --source $CadNativeCandidateSource --product $Product
  if ($LASTEXITCODE -ne 0) { throw "Native CAD candidate staging failed" }
} else {
  foreach ($relativePath in @("@mlightcad\libredwg-web\wasm\libredwg-web.wasm", "@mlightcad\libredwg-converter\dist\libredwg-web.wasm")) {
    $publishedWasm = Join-Path (Join-Path $Product "bundles\tender-host\node_modules") $relativePath
    if (-not (Test-Path -LiteralPath $publishedWasm)) { throw "CAD npm WASM missing before clean-runtime staging: $publishedWasm" }
    Remove-Item -LiteralPath $publishedWasm -Force
  }
}

# The optional engine stays inside its removable bundle. Default preparation
# never installs Python or reaches into a developer's Python installation.
if ($BimRuntimeSource) {
  $bimSource = (Resolve-Path -LiteralPath $BimRuntimeSource).Path
  $bimVerifyArgs = @($bimSource)
  if (-not $BimLocalValidationOnly) { $bimVerifyArgs += "--public" }
  & $node (Join-Path $Root "scripts\verify-bim-runtime.mjs") @bimVerifyArgs
  if ($LASTEXITCODE -ne 0) { throw "BIM source runtime verification failed" }
  $bimTarget = [System.IO.Path]::GetFullPath((Join-Path $Product "bundles\engineering-bim\runtime"))
  $productFull = [System.IO.Path]::GetFullPath($Product).TrimEnd('\') + '\'
  if (-not $bimTarget.StartsWith($productFull, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "BIM runtime target escaped product staging"
  }
  if (Test-Path -LiteralPath $bimTarget) {
    if ((Get-Item -LiteralPath $bimTarget).LinkType) { throw "Refusing to replace linked BIM runtime target" }
    Remove-Item -LiteralPath $bimTarget -Recurse -Force
  }
  robocopy $bimSource $bimTarget /E /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "BIM runtime copy failed: $LASTEXITCODE" }
  & $nodeDest (Join-Path $Root "scripts\verify-bim-runtime.mjs") --product $Product
  if ($LASTEXITCODE -ne 0) { throw "Staged BIM runtime cold load failed" }
  if ($BimLocalValidationOnly) { Write-Warning "BIM engine included for private local validation only; public redistribution has not passed review." }
}

& $nodeDest (Join-Path $Root "scripts\verify-engineering-runtime.mjs") $Product
if ($LASTEXITCODE -ne 0) { throw "Staged engineering PDF/CAD native runtime verification failed" }

if ($IncludeLicensedUniver) {
  & $node (Join-Path $Root "scripts\univer-public-release.mjs") assert-tree $Product
  if ($LASTEXITCODE -ne 0) { throw "official Univer runtime verification failed" }
} else {
  & $node (Join-Path $Root "scripts\verify-unbundled-office.mjs") $Product
  if ($LASTEXITCODE -ne 0) { throw "Windows staging contains an unexpected Office bundle" }
}

$dshLink = Get-Item -LiteralPath $Dsh
if ($dshLink.LinkType) {
  $Dsh = @($dshLink.Target)[0]
  Write-Host "Resolved vendor/deepseek-harness $($dshLink.LinkType) -> $Dsh"
}
node (Join-Path $Root "scripts\dsh-build-receipt.mjs") verify `
  --dsh $Dsh --product $Root --receipt $DshBuildReceipt --source
if ($LASTEXITCODE -ne 0) { throw "DSH source build receipt verification failed" }

$dshTarget = Join-Path $Runtime "deepseek-harness"
$runtimeFull = [System.IO.Path]::GetFullPath($Runtime).TrimEnd('\') + '\'
$dshTarget = [System.IO.Path]::GetFullPath($dshTarget)
if (-not $dshTarget.StartsWith($runtimeFull, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "refusing to replace DSH runtime outside staging directory: $dshTarget"
}
if (Test-Path $dshTarget) {
  $existing = Get-Item -LiteralPath $dshTarget
  if ($existing.LinkType) {
    $existing.Delete()
  } else {
    Remove-Item -LiteralPath $dshTarget -Recurse -Force
  }
}
if ($FullCopy) {
  Write-Host "Copying DeepSeek Harness source and build artifacts from $Dsh..."
  $roboArgs = @(
    $Dsh, $dshTarget, "/E", "/XJ", "/MT:16", "/R:1", "/W:1",
    "/XD"
  )
  $roboArgs += $WindowsDshCopyExcludedDirectoryNames
  # Package docs contain declared plugin descriptions and their local artwork.
  $roboArgs += @($DshRuntimeFilePolicy.excludedRootDirectoryNames | ForEach-Object { Join-Path $Dsh $_ })
  $roboArgs += "/XF"
  $roboArgs += @($DshRuntimeFilePolicy.excludedFileNames)
  $roboArgs += @($DshRuntimeFilePolicy.excludedFileGlobs)
  $roboArgs += @("/NFL", "/NDL", "/NJH", "/NJS", "/nc", "/ns", "/np")
  robocopy @roboArgs | Out-Null
  if ($LASTEXITCODE -ge 8) {
    Write-Host "robocopy first pass exited $LASTEXITCODE, retrying once..."
    robocopy @roboArgs | Out-Null
  }
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }
  $copied = Get-Item -LiteralPath $dshTarget
  if ($copied.LinkType) {
    throw "FullCopy produced a $($copied.LinkType) at $dshTarget; installer would not be portable"
  }
  foreach ($need in @("package.json", "apps\web\dist\index.html", "apps\cli\lib\bin.js")) {
    if (-not (Test-Path (Join-Path $dshTarget $need))) {
      throw "FullCopy missing $need"
    }
  }
  $productionState = Join-Path $Root ".codex-temp\windows-production-runtime"
  New-Item -ItemType Directory -Force -Path $productionState, (Join-Path $productionState "temp") | Out-Null
  $emptyNpmUserConfig = Join-Path $productionState "empty-user-npmrc"
  $emptyNpmGlobalConfig = Join-Path $productionState "empty-global-npmrc"
  [System.IO.File]::WriteAllText($emptyNpmUserConfig, "", [System.Text.UTF8Encoding]::new($false))
  [System.IO.File]::WriteAllText($emptyNpmGlobalConfig, "", [System.Text.UTF8Encoding]::new($false))
  $productionEnvironment = @{
    PATH = "$NodeDir;$env:PATH"
    NODE_OPTIONS = ""
    NODE_PATH = ""
    TEMP = (Join-Path $productionState "temp")
    TMP = (Join-Path $productionState "temp")
    XDG_CACHE_HOME = (Join-Path $productionState "cache")
    XDG_CONFIG_HOME = (Join-Path $productionState "config")
    XDG_STATE_HOME = (Join-Path $productionState "state")
    NPM_CONFIG_CACHE = (Join-Path $productionState "npm-cache")
    NPM_CONFIG_USERCONFIG = $emptyNpmUserConfig
    NPM_CONFIG_GLOBALCONFIG = $emptyNpmGlobalConfig
    PNPM_HOME = (Join-Path $productionState "pnpm-home")
    NODE_COMPILE_CACHE = (Join-Path $productionState "node-cache")
  }
  $previousEnvironment = @{}
  Copy-Item -LiteralPath $DshBuildReceipt -Destination (Join-Path $dshTarget $DshReceiptName) -Force
  $selectedDistribution = (Get-Content (Join-Path $Product "package.json") -Raw | ConvertFrom-Json).agentPiProduct.edition -eq "mainline"
  $installTarget = $dshTarget
  if ($selectedDistribution) {
    & $nodeDest (Join-Path $Root "scripts\dsh-distribution-policy.mjs") metadata $dshTarget $Product $Dsh
    if ($LASTEXITCODE -ne 0) { throw "DSH workspace manifest metadata staging failed" }
    # pnpm applies the reviewed node-pty patch using process.chdir, which still
    # requires a short Windows path even when file copying supports long paths.
    $installTarget = Join-Path $Root (".codex-temp\si-" + [guid]::NewGuid().ToString("N").Substring(0, 12))
    & $nodeDest (Join-Path $Root "scripts\dsh-distribution-policy.mjs") prepare $dshTarget $Product $installTarget
    if ($LASTEXITCODE -ne 0) { throw "DSH selected production workspace preparation failed" }
  }
  $stagedLock = Join-Path $installTarget "pnpm-lock.yaml"
  $stagedLockHash = (Get-FileHash -LiteralPath $stagedLock -Algorithm SHA256).Hash
  try {
    foreach ($name in $productionEnvironment.Keys) {
      $previousEnvironment[$name] = [System.Environment]::GetEnvironmentVariable($name, "Process")
      [System.Environment]::SetEnvironmentVariable($name, $productionEnvironment[$name], "Process")
    }
    Write-Host "Installing locked DSH production dependencies in staging..."
    & $nodeDest $bundledPnpmCli --dir $installTarget install --prod --frozen-lockfile --ignore-scripts --prefer-offline `
      --store-dir (Join-Path $productionState "store") --registry https://registry.npmjs.org/
    if ($LASTEXITCODE -ne 0) { throw "DSH production dependency install failed" }
    if ((Get-FileHash -LiteralPath $stagedLock -Algorithm SHA256).Hash -ne $stagedLockHash) {
      throw "DSH production install changed the frozen lockfile"
    }
  } finally {
    foreach ($name in $previousEnvironment.Keys) {
      [System.Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], "Process")
    }
  }
  if ($selectedDistribution) {
    & $nodeDest (Join-Path $Root "scripts\dsh-distribution-policy.mjs") project $installTarget $dshTarget
    if ($LASTEXITCODE -ne 0) { throw "DSH selected production dependency projection failed" }
  }
  & $nodeDest (Join-Path $Root "scripts\repair-dsh-runtime-peers.mjs") $dshTarget
  if ($LASTEXITCODE -ne 0) { throw "DSH production workspace peer repair failed" }
  & $nodeDest (Join-Path $Root "scripts\stage-office-engine.mjs") $dshTarget
  if ($LASTEXITCODE -ne 0) { throw "stage official Office engine failed" }
  Write-Host "Writing staged production symlink manifest and repairing junctions..."
  & $nodeDest (Join-Path $Root "scripts\repair-dsh-links.mjs") write $dshTarget
  if ($LASTEXITCODE -ne 0) { throw "write dsh link manifest failed" }
  & $nodeDest (Join-Path $Root "scripts\repair-dsh-links.mjs") repair $dshTarget
  if ($LASTEXITCODE -ne 0) { throw "repair dsh links failed" }
  Copy-Item -LiteralPath $DshBuildReceipt -Destination (Join-Path $dshTarget $DshReceiptName) -Force
  if ($selectedDistribution) {
    & $nodeDest (Join-Path $Root "scripts\prune-runtime-debug-maps.mjs") --apply $Runtime
    if ($LASTEXITCODE -ne 0) { throw "Staged dependency debug-map cleanup failed" }
    & $nodeDest (Join-Path $Root "scripts\dsh-distribution-policy.mjs") seal $dshTarget $Product
    if ($LASTEXITCODE -ne 0) { throw "DSH selected production inventory sealing failed" }
  }
} else {
  cmd /c "mklink /J `"$dshTarget`" `"$Dsh`"" | Out-Null
}

if ($Measure) {
  & (Join-Path $Root "scripts\measure-dsh-size.ps1")
}
node (Join-Path $Root "scripts\apply-runtime-overlays.mjs") $dshTarget $Product
if ($LASTEXITCODE -ne 0) { throw "apply desktop runtime overlays failed" }
$stagedDshReceipt = if ($FullCopy) { Join-Path $dshTarget $DshReceiptName } else { $DshBuildReceipt }
node (Join-Path $Root "scripts\dsh-build-receipt.mjs") verify `
  --dsh $dshTarget --product $Product --receipt $stagedDshReceipt
if ($LASTEXITCODE -ne 0) { throw "staged DSH build receipt verification failed" }
& $nodeDest (Join-Path $Root "scripts\verify-writing-dna-skill.mjs") $Product
if ($LASTEXITCODE -ne 0) { throw "Writing DNA Windows payload lost or changed an upstream file" }
& $nodeDest (Join-Path $Root "scripts\verify-dsh-runtime.mjs") $dshTarget $Product --native
if ($LASTEXITCODE -ne 0) { throw "staged DSH runtime verification failed" }

Write-Host "Runtime staged at $Runtime"
Write-Host "pack:win uses extraResources/runtime. Full installer: prepare-win-runtime.ps1 -FullCopy"
