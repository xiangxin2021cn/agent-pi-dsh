param(
  [switch]$SkipPrepare,
  [switch]$DirOnly,
  [switch]$ReuseUnpacked,
  [switch]$ToolchainOnly,
  [switch]$IncludeLicensedUniver,
  [string]$CadCleanOutput = $env:AGENT_PI_CAD_CLEAN_OUTPUT,
  [string]$CadNativeCandidateSource,
  [switch]$UseVerifiedDshBuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Desktop = Join-Path $Root "apps\desktop"
$DesktopConfig = Get-Content (Join-Path $Desktop "package.json") -Raw | ConvertFrom-Json
$ProductConfig = Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json
$AppVersion = $DesktopConfig.version
$ProductEdition = if ($ProductConfig.agentPiProduct.edition) { $ProductConfig.agentPiProduct.edition } else { "mainline" }
if ($CadNativeCandidateSource -and $ProductEdition -ne "mainline") { throw "Native CAD local acceptance is restricted to the mainline Windows product" }
if ($UseVerifiedDshBuild -and -not $CadNativeCandidateSource) { throw "Reusing a verified DSH build is restricted to a local native CAD candidate" }
$ArtifactStem = if ($ProductConfig.agentPiProduct.artifactStem) { $ProductConfig.agentPiProduct.artifactStem } else { "Agent-Pi-DSH" }
$BuildRevision = $ProductConfig.agentPiProduct.buildRevision
$DesktopBuildRevision = $DesktopConfig.agentPiProduct.buildRevision
$HasBuildRevision = $ProductConfig.agentPiProduct -and ($ProductConfig.agentPiProduct.PSObject.Properties.Name -contains "buildRevision")
$DesktopHasBuildRevision = $DesktopConfig.agentPiProduct -and ($DesktopConfig.agentPiProduct.PSObject.Properties.Name -contains "buildRevision")
if ($HasBuildRevision -or $DesktopHasBuildRevision) {
  if (-not $HasBuildRevision -or -not $DesktopHasBuildRevision -or $BuildRevision -cne $DesktopBuildRevision) { throw "Product and desktop build revision mismatch" }
  if ($BuildRevision -isnot [string] -or $BuildRevision -cnotmatch '^(?:hotfix\.[1-9][0-9]*|rebuild\.[12])\z') { throw "Invalid Windows build revision" }
}
$ExecutableName = $DesktopConfig.build.win.executableName
$ProductName = $DesktopConfig.build.productName
$ProductId = $DesktopConfig.build.appId
$ProductUserData = if ($ProductEdition -eq "tender") { "agent-pi-dsh-tender-desktop" } else { "agent-pi-dsh-desktop" }
$ProductUninstallKey = if ($ProductEdition -eq "tender") { "AgentPiDSHTender" } else { "AgentPiDSH" }
if ([version]$AppVersion -ge [version]"3.6.0" -and ($SkipPrepare -or $ReuseUnpacked)) {
  throw "Agent Pi DSH $AppVersion packaging forbids -SkipPrepare and -ReuseUnpacked"
}
if ($IncludeLicensedUniver -and ($SkipPrepare -or $ReuseUnpacked)) {
  throw "-IncludeLicensedUniver requires a fresh runtime and unpacked application"
}
$ArtifactVersion = if ($HasBuildRevision) { "$AppVersion-$BuildRevision" } else { $AppVersion }
$InstallerName = "$ArtifactStem-$ArtifactVersion-x64.exe"
if ($CadNativeCandidateSource) { $InstallerName = "$ArtifactStem-$ArtifactVersion-cad-native-candidate-x64.exe" }
$Dsh = Join-Path $Root "vendor\deepseek-harness"
$WebDist = Join-Path $Dsh "apps\web\dist\index.html"
$Biz = Join-Path $Root "packages\business-core"
$TenderHost = Join-Path $Root "bundles\tender-host"
$NsisScript = Join-Path $Root "scripts\nsis\setup.nsi"
$IconSrc = Join-Path $Desktop "brand\app-logo.png"
if (-not (Test-Path $IconSrc)) { $IconSrc = Join-Path $Root "AgentPI-logo-2.png" }
$IconDir = Join-Path $Desktop "build"
$IconDest = Join-Path $IconDir "icon.png"
$InstallerIcon = Join-Path $IconDir "icon.ico"
$InstallerHeader = Join-Path $IconDir "installer-header.bmp"
$DshReceiptName = "DSH-BUILD-RECEIPT.json"
$DshBuildReceipt = Join-Path $Root ".codex-temp\dsh-build\$DshReceiptName"

function Get-NodeNpmCli {
  $node = (Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
  $candidates = @(
    (Join-Path (Split-Path -Parent $node) "node_modules\npm\bin\npm-cli.js"),
    (Join-Path $env:ProgramFiles "nodejs\node_modules\npm\bin\npm-cli.js")
  ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique
  $npmCli = $candidates | Select-Object -First 1
  if (-not $npmCli) {
    throw "npm-cli.js missing for resolved node executable: $node"
  }
  return @{ Node = $node; NpmCli = $npmCli }
}

function Invoke-NpmCommand([string]$dir, [string]$label, [string[]]$npmArgs) {
  $tool = Get-NodeNpmCli
  $npmExit = 1
  Push-Location $dir
  try {
    & $tool.Node $tool.NpmCli @npmArgs
    $npmExit = $LASTEXITCODE
  } finally {
    Pop-Location
  }
  if ($npmExit -ne 0) { throw "$label npm $($npmArgs -join ' ') failed: $npmExit" }
}

function Invoke-DesktopToolchain {
  $expectedElectron = $DesktopConfig.devDependencies.electron
  $expectedBuilder = $DesktopConfig.devDependencies.'electron-builder'
  $electronManifest = Join-Path $Desktop "node_modules\electron\package.json"
  $builderManifest = Join-Path $Desktop "node_modules\electron-builder\package.json"
  if (-not (Test-Path -LiteralPath $electronManifest) -or -not (Test-Path -LiteralPath $builderManifest) -or
      (Get-Content -LiteralPath $electronManifest -Raw | ConvertFrom-Json).version -cne $expectedElectron -or
      (Get-Content -LiteralPath $builderManifest -Raw | ConvertFrom-Json).version -cne $expectedBuilder) {
    Write-Host "Installing locked desktop pack dependencies..."
    Invoke-NpmCommand $Desktop "desktop" @("ci", "--no-fund", "--no-audit")
  }

  $electronVer = Join-Path $Desktop "node_modules\electron\dist\version"
  if (-not (Test-Path -LiteralPath $electronVer) -or
      (Get-Content -LiteralPath $electronVer -Raw).Trim().TrimStart('v') -cne $expectedElectron) {
    $installElectron = Join-Path $Desktop "node_modules\.bin\install-electron.cmd"
    if (-not (Test-Path $installElectron)) { throw "local install-electron.cmd missing: $installElectron" }
    Write-Host "Installing pinned Electron $expectedElectron..."
    $electronExit = 1
    Push-Location $Desktop
    try {
      & $installElectron --no
      $electronExit = $LASTEXITCODE
    } finally {
      Pop-Location
    }
    if ($electronExit -ne 0) { throw "local install-electron.cmd --no failed: $electronExit" }
  }
  if ((Get-Content -LiteralPath $electronVer -Raw).Trim().TrimStart('v') -cne $expectedElectron) {
    throw "Installed Electron binary does not match desktop pin $expectedElectron"
  }
  Write-Host "Electron binary $expectedElectron"
}

function Invoke-DesktopElectronBuilder {
  $electronBuilder = Join-Path $Desktop "node_modules\.bin\electron-builder.cmd"
  if (-not (Test-Path $electronBuilder)) { throw "local electron-builder.cmd missing: $electronBuilder" }
  $builderExit = 1
  Push-Location $Desktop
  try {
    & $electronBuilder --win --dir | Out-Host
    $builderExit = $LASTEXITCODE
  } finally {
    Pop-Location
  }
  return $builderExit
}

function Find-7zaDir {
  $cached = Get-ChildItem "$env:LOCALAPPDATA\electron-builder\Cache" -Recurse -Filter "7za.exe" -ErrorAction SilentlyContinue |
    Where-Object { $_.DirectoryName -notmatch 'dist-nsis' } |
    Select-Object -First 1
  if ($cached) { return $cached.DirectoryName }
  throw "7za.exe not found. Install electron-builder once so it caches 7-Zip."
}

function Install-7zaSnlWrapper {
  $dir = Find-7zaDir
  $sevenZip = Join-Path $dir "7za.exe"
  $orig = Join-Path $dir "7za-orig.exe"
  $wrapCs = Join-Path $Root "scripts\7za-snl-wrapper.cs"
  $wrapExe = Join-Path $dir "7za-wrap.exe"
  $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
  if (-not (Test-Path $orig)) {
    Copy-Item -Force $sevenZip $orig
  }
  if (Test-Path $csc) {
    & $csc /nologo /out:$wrapExe $wrapCs
    if ($LASTEXITCODE -eq 0) {
      Copy-Item -Force $wrapExe $sevenZip
      Write-Host "Installed 7za -snl wrapper so electron-builder does not follow junctions"
    }
  }
  return $orig
}

function Find-PayloadSevenZip {
  # Prefer the proven copy shipped with earlier installers: Defender tends to
  # block freshly (re)named executables inside the electron-builder cache.
  $candidates = @(Join-Path $Desktop "dist-nsis\7za.exe")
  $dir = $null
  try { $dir = Find-7zaDir } catch {}
  if ($dir) {
    $candidates += (Join-Path $dir "7za-orig.exe")
    $candidates += (Join-Path $dir "7za.exe")
  }
  foreach ($p in $candidates) {
    # >100KB filters out the tiny -snl wrapper that replaces the cached 7za.
    if ((Test-Path $p) -and (Get-Item $p).Length -gt 100KB) { return $p }
  }
  throw "no usable 7za.exe found; install 7-Zip or restore electron-builder cache"
}

function Find-Makensis {
  foreach ($path in @(
    "${env:ProgramFiles(x86)}\NSIS\makensis.exe",
    "$env:ProgramFiles\NSIS\makensis.exe"
  )) {
    if (Test-Path $path) { return $path }
  }
  throw "makensis.exe not found. Install NSIS (https://nsis.sourceforge.io/)."
}

function Test-CadViewerAssets([string]$dir) {
  if (-not (Test-Path (Join-Path $dir "index.html"))) { return $false }
  $files = @(Get-ChildItem -LiteralPath $dir -Recurse -File -ErrorAction SilentlyContinue)
  $names = @($files | ForEach-Object { $_.Name })
  $mainJs = @($files | Where-Object {
    $_.Extension -eq ".js" -and $_.Name -notin @("libredwg-parser-worker.js", "mtext-renderer-worker.js")
  })
  $fallbackFont = Join-Path $dir "resources\fonts\SourceHanSansCN-Regular.otf"
  return (
    $mainJs.Count -gt 0 -and
    @($files | Where-Object { $_.Extension -eq ".css" }).Count -gt 0 -and
    $names -contains "libredwg-parser-worker.js" -and
    $names -contains "libredwg-web.wasm" -and
    $names -contains "mtext-renderer-worker.js" -and
    (Test-Path (Join-Path $dir "CAD-CLEAN-BUILD.json")) -and
    (Test-Path (Join-Path $dir "LICENSE-BOUNDARY.md")) -and
    (Test-Path (Join-Path $dir "THIRD_PARTY_NOTICES.md")) -and
    (Test-Path (Join-Path $dir "licenses\mlightcad-cad-simple-viewer-LICENSE")) -and
    (Test-Path (Join-Path $dir "licenses\mlightcad-libredwg-converter-LICENSE")) -and
    (Test-Path (Join-Path $dir "licenses\GPL-3.0.txt")) -and
    (Select-String -LiteralPath (Join-Path $dir "licenses\GPL-3.0.txt") -SimpleMatch "GNU GENERAL PUBLIC LICENSE" -Quiet) -and
    (Test-Path (Join-Path $dir "resources\fonts\fonts.json")) -and
    (Test-Path $fallbackFont) -and
    ((Get-FileHash -LiteralPath $fallbackFont -Algorithm SHA256).Hash -eq "E2BC8A2E7F37474B774FFF8DB758681ECE40BB6947A90D571BCE9DD60671A8E4") -and
    (Test-Path (Join-Path $dir "resources\fonts\OFL-1.1.txt")) -and
    (Test-Path (Join-Path $dir "licenses\SourceHanSansCN-OFL-1.1.txt"))
  )
}

function Assert-CadViewerAssets([string]$dir, [string]$label) {
  if (-not (Test-CadViewerAssets $dir)) {
    throw "$label CAD viewer assets incomplete: $dir"
  }
}

function Assert-CadCleanRelease([string]$dir, [string]$label) {
  & node (Join-Path $Root "scripts\cad-clean-release.mjs") verify `
    --archive $CadSourceArchive `
    --checksum $CadSourceChecksum `
    --runtime-dir $dir
  if ($LASTEXITCODE -ne 0) { throw "$label clean CAD verification failed: $LASTEXITCODE" }
  Assert-CadViewerAssets $dir $label
}

function Install-CadCleanRuntime([string]$destination, [string]$label) {
  $rootFull = [System.IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
  $destinationFull = [System.IO.Path]::GetFullPath($destination)
  if (-not $destinationFull.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "refusing to replace CAD runtime outside repository: $destinationFull"
  }
  if (Test-Path -LiteralPath $destinationFull) {
    Remove-Item -LiteralPath $destinationFull -Recurse -Force
  }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destinationFull) | Out-Null
  Copy-Item -LiteralPath $CadViewer -Destination $destinationFull -Recurse
  Assert-CadCleanRelease $destinationFull $label
}

function Test-UnpackedApp([string]$dir) {
  $need = @(
    (Join-Path $dir "$ExecutableName.exe"),
    (Join-Path $dir "resources\runtime\node\node.exe"),
    (Join-Path $dir "resources\runtime\deepseek-harness\package.json"),
    (Join-Path $dir "resources\runtime\deepseek-harness\$DshReceiptName"),
    (Join-Path $dir "resources\runtime\deepseek-harness\apps\web\dist\index.html"),
    (Join-Path $dir "resources\runtime\product\scripts\repair-dsh-links.mjs"),
    (Join-Path $dir "resources\runtime\product\LICENSE"),
    (Join-Path $dir "resources\runtime\product\bundles\agent-pi-compaction\lib\index.js"),
    (Join-Path $dir "resources\runtime\product\bundles\tender-host\node_modules\pdf-lib\package.json"),
    (Join-Path $dir "resources\runtime\product\packages\business-core\node_modules\zod\package.json")
  )
  $cadViewer = Join-Path $dir "resources\runtime\product\bundles\tender-web\lib\cad-viewer"
  if (($need | Where-Object { -not (Test-Path $_) }).Count -ne 0) {
    return $false
  }
  $product = Join-Path $dir "resources\runtime\product"
  if ($CadNativeCandidateSource) {
    & node (Join-Path $Root "scripts\cad-native-candidate.mjs") verify --root $Root --product $product *> $null
    if ($LASTEXITCODE -ne 0) { return $false }
  } elseif (-not (Test-CadViewerAssets $cadViewer)) {
    return $false
  }
  & node (Join-Path $product "scripts\patch-anysearch-alpha1.mjs") --verify (Join-Path $product "vendor\anysearch-dsh") *> $null
  if ($LASTEXITCODE -ne 0) { return $false }
  if ($IncludeLicensedUniver) {
    & node (Join-Path $Root "scripts\installer-univer-lifecycle.mjs") verify-product $product --required *> $null
    return $LASTEXITCODE -eq 0
  }
  & node (Join-Path $Root "scripts\verify-unbundled-office.mjs") $product *> $null
  return $LASTEXITCODE -eq 0
}

if ($ToolchainOnly) {
  Invoke-DesktopToolchain
  $toolchainBuilderExit = Invoke-DesktopElectronBuilder
  if ($toolchainBuilderExit -ne 0) { throw "local electron-builder.cmd failed: $toolchainBuilderExit" }
  return
}

& node (Join-Path $Root "scripts\patch-anysearch-alpha1.mjs") --verify (Join-Path $Root "vendor\anysearch-dsh")
if ($LASTEXITCODE -ne 0) { throw "reviewed AnySearch source verification failed" }

if ($IncludeLicensedUniver) {
  # Ship the complete pinned upstream plugin, including its original licenses.
  & node (Join-Path $Root "scripts\univer-public-release.mjs") assert-tree $Root *> $null
  if ($LASTEXITCODE -ne 0) {
    & node (Join-Path $Root "scripts\materialize-dsh-univer-office.mjs")
    if ($LASTEXITCODE -ne 0) { throw "official Univer materialization failed" }
    $licensedUniver = Join-Path $Root "vendor\dsh-univer-office"
    & node (Join-Path $Root "scripts\install-univer-runtime-deps.mjs") $licensedUniver
    if ($LASTEXITCODE -ne 0) { throw "official Univer runtime dependency installation failed" }
  }
  & node (Join-Path $Root "scripts\installer-univer-lifecycle.mjs") verify-product $Root --required
  if ($LASTEXITCODE -ne 0) { throw "licensed Univer source verification failed" }
  & node (Join-Path $Root "scripts\univer-public-release.mjs") assert-tree $Root
  if ($LASTEXITCODE -ne 0) { throw "official Univer source verification failed" }
}

$ReleaseDir = Join-Path $Root "release"
New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
if ($CadNativeCandidateSource) {
  $CadNativeCandidateSource = (Resolve-Path -LiteralPath $CadNativeCandidateSource -ErrorAction Stop).Path
  & node (Join-Path $Root "scripts\cad-native-candidate.mjs") verify-source --root $Root --source $CadNativeCandidateSource
  if ($LASTEXITCODE -ne 0) { throw "Native CAD candidate source verification failed" }
} else {
  if (-not $CadCleanOutput) { $CadCleanOutput = Join-Path $Root ".codex-temp\cad-clean-output" }
  $CadCleanOutput = (Resolve-Path -LiteralPath $CadCleanOutput -ErrorAction Stop).Path
  $CadViewer = Join-Path $CadCleanOutput "cad-viewer"
  $CadSourceName = (Get-Content (Join-Path $Root "scripts\cad-clean-pins.json") -Raw | ConvertFrom-Json).sourceArchive
  $CadSourceArchive = Join-Path $CadCleanOutput $CadSourceName
  $CadSourceChecksum = "$CadSourceArchive.sha256"
  Assert-CadCleanRelease $CadViewer "clean build input"
  foreach ($sourcePath in @($CadSourceArchive, $CadSourceChecksum)) {
    $target = Join-Path $ReleaseDir (Split-Path -Leaf $sourcePath)
    if ([System.IO.Path]::GetFullPath($sourcePath) -ne [System.IO.Path]::GetFullPath($target)) {
      Copy-Item -LiteralPath $sourcePath -Destination $target -Force
    }
  }
}

& node (Join-Path $Root "scripts\kernel-version-policy.mjs") --history
if ($LASTEXITCODE -ne 0) { throw "kernel version policy failed: $LASTEXITCODE" }
& node (Join-Path $Root "scripts\apply-dsh-patches.mjs") $Dsh
if ($LASTEXITCODE -ne 0) { throw "Agent Pi DSH clean-kernel guard failed" }
if (-not $UseVerifiedDshBuild) {
  & node (Join-Path $Root "scripts\dsh-build-receipt.mjs") build `
    --dsh $Dsh --product $Root --receipt $DshBuildReceipt
  if ($LASTEXITCODE -ne 0) { throw "official DSH build and receipt generation failed: $LASTEXITCODE" }
}
& node (Join-Path $Root "scripts\dsh-build-receipt.mjs") verify `
  --dsh $Dsh --product $Root --receipt $DshBuildReceipt --source
if ($LASTEXITCODE -ne 0) { throw "DSH source build receipt verification failed: $LASTEXITCODE" }
& node --test (Join-Path $Root "scripts\attachment-message-v4.test.mjs")
if ($LASTEXITCODE -ne 0) { throw "official V4 attachment message regression failed: $LASTEXITCODE" }

if (-not (Test-Path (Join-Path $Dsh "package.json"))) {
  throw "vendor/deepseek-harness missing"
}
if (-not (Test-Path $WebDist)) {
  throw "dsh web dist missing. In vendor/deepseek-harness run: pnpm run build:web"
}
if (-not (Test-Path (Join-Path $Root "vendor\dsh-super-injector\lib\index.js"))) {
  throw "vendor/dsh-super-injector incomplete. Run scripts/vendor-dsh-plugins.ps1"
}
if (-not (Test-Path (Join-Path $Root "vendor\dsh-router-standard\preset\agent.cordis.yml"))) {
  throw "vendor/dsh-router-standard incomplete. Run scripts/vendor-dsh-plugins.ps1"
}
if (-not (Test-Path (Join-Path $Root "bundles\agent-pi-compaction\lib\index.js"))) {
  throw "bundles/agent-pi-compaction incomplete"
}
if (-not (Test-Path (Join-Path $Root "vendor\anysearch-dsh\lib\index.js"))) {
  throw "vendor/anysearch-dsh incomplete. Materialize the pinned anysearch-dsh package with built lib/"
}
function Find-BrandPython {
  $resolved = Get-Command python -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\python.exe"),
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"),
    (Join-Path $env:ProgramFiles "Python313\python.exe"),
    (Join-Path $env:ProgramFiles "Python312\python.exe"),
    (Join-Path $env:ProgramFiles "Python310\python.exe"),
    $(if ($resolved) { $resolved.Source })
  ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique
  $python = $candidates | Select-Object -First 1
  if (-not $python) { throw "Python with Pillow is required to build the installer brand assets" }
  return $python
}
if (-not (Test-Path $NsisScript)) {
  throw "NSIS script missing: $NsisScript"
}

foreach ($marker in @((Join-Path $Biz "node_modules\zod\package.json"), (Join-Path $TenderHost "node_modules\js-yaml\package.json"))) {
  if (-not (Test-Path -LiteralPath $marker)) { throw "Build dependencies are missing; provision the checkout before packaging: $marker" }
}
Write-Host "Source build dependencies verified; locked production dependencies are installed only in staging."

if ($CadNativeCandidateSource) {
  Write-Host "Using verified Windows native CAD local candidate from $CadNativeCandidateSource"
} else {
  Write-Host "Using verified clean MLightCAD viewer from $CadCleanOutput"
}

Write-Host "Building tender-web client from source modules..."
node (Join-Path $Root "scripts\build-tender-client.mjs")
if ($LASTEXITCODE -ne 0) { throw "tender-web client build failed" }

New-Item -ItemType Directory -Force -Path $IconDir | Out-Null
if (Test-Path $IconSrc) { Copy-Item -Force $IconSrc $IconDest }
$brandPython = Find-BrandPython
& $brandPython (Join-Path $Root "scripts\make-installer-brand.py") $IconSrc $InstallerIcon $InstallerHeader
if ($LASTEXITCODE -ne 0) { throw "installer brand generation failed: $LASTEXITCODE" }

if (-not $CadNativeCandidateSource) {
  Install-CadCleanRuntime (Join-Path $Root "bundles\tender-web\lib\cad-viewer") "source runtime before preparation"
}

if (-not $SkipPrepare) {
  if ($IncludeLicensedUniver) {
    & (Join-Path $Root "scripts\prepare-win-runtime.ps1") -FullCopy -IncludeLicensedUniver -DshBuildReceipt $DshBuildReceipt -CadNativeCandidateSource $CadNativeCandidateSource
  } else {
    & (Join-Path $Root "scripts\prepare-win-runtime.ps1") -FullCopy -DshBuildReceipt $DshBuildReceipt -CadNativeCandidateSource $CadNativeCandidateSource
  }
}
$runtimeCadViewer = Join-Path $Desktop "runtime\product\bundles\tender-web\lib\cad-viewer"
if ($CadNativeCandidateSource) {
  & node (Join-Path $Root "scripts\cad-native-candidate.mjs") verify --root $Root --product (Join-Path $Desktop "runtime\product")
  if ($LASTEXITCODE -ne 0) { throw "Staged native CAD candidate verification failed" }
} else {
  Install-CadCleanRuntime $runtimeCadViewer "staged Windows runtime"
  & node (Join-Path $Root "scripts\cad-browser-decoder-release.mjs") (Join-Path $Desktop "runtime\product")
  if ($LASTEXITCODE -ne 0) { throw "Staged CAD browser decoder binding verification failed" }
}

Invoke-DesktopToolchain

$runtime = Join-Path $Desktop "runtime"
$runtimeFull = [System.IO.Path]::GetFullPath($runtime).TrimEnd('\') + '\'
Get-ChildItem -LiteralPath $runtime -Force -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -like "*.trash" } |
  ForEach-Object {
    $trashPath = [System.IO.Path]::GetFullPath($_.FullName)
    if (-not $trashPath.StartsWith($runtimeFull, [System.StringComparison]::OrdinalIgnoreCase)) {
      throw "refusing to remove stale item outside runtime: $trashPath"
    }
    Write-Host "Removing $trashPath from runtime before pack"
    if ($_.LinkType) { $_.Delete() }
    else { Remove-Item -LiteralPath $trashPath -Recurse -Force }
  }

$unpackedRoot = Join-Path $Desktop "dist-unpacked"
$nsisRoot = Join-Path $Desktop "dist-nsis"
$unpacked = Join-Path $unpackedRoot "win-unpacked"
$reuseCandidates = @(
  $unpacked,
  (Join-Path $Desktop "dist-fresh\win-unpacked"),
  (Join-Path $Desktop "dist-release\win-unpacked")
)
$existing = $reuseCandidates | Where-Object { Test-UnpackedApp $_ } | Select-Object -First 1

if ($ReuseUnpacked -and $existing) {
  $unpacked = $existing
  Write-Host "Reusing unpacked app at $unpacked"
} else {
  New-Item -ItemType Directory -Force -Path $unpackedRoot | Out-Null
  $env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
  $exit = 1
  foreach ($attempt in 1..3) {
    Write-Host "electron-builder attempt $attempt --win --dir (no NSIS 7z)"
    $exit = Invoke-DesktopElectronBuilder
    if ($exit -eq 0 -and (Test-UnpackedApp $unpacked)) { break }
    Write-Host "electron-builder exited $exit; retrying after brief wait..."
    Start-Sleep -Seconds (3 * $attempt)
  }
  if ($exit -ne 0 -or -not (Test-UnpackedApp $unpacked)) {
    throw "electron-builder --dir failed to produce a complete win-unpacked app"
  }
}

$repairSrc = Join-Path $Root "scripts\repair-dsh-links.mjs"
$repairDests = @(
  (Join-Path $Desktop "runtime\product\scripts\repair-dsh-links.mjs"),
  (Join-Path $unpacked "resources\runtime\product\scripts\repair-dsh-links.mjs")
)
foreach ($dest in $repairDests) {
  $dir = Split-Path -Parent $dest
  if (Test-Path $dir) {
    Copy-Item -Force $repairSrc $dest
    Write-Host "Synced repair-dsh-links.mjs -> $dest"
  }
}

# ReuseUnpacked does not restage runtime. Copy the product tree that this
# build actually changed, then flip shipped presets to web_fetch.
$unpackedProduct = Join-Path $unpacked "resources\runtime\product"
if ($ReuseUnpacked -and (Test-Path $unpackedProduct)) {
  foreach ($item in @(
    "scripts",
    "bundles",
    "skills",
    "knowledge",
    "LICENSE",
    "README.md",
    "THIRD_PARTY_NOTICES.md",
    "vendor\dshmarket",
    "vendor\anysearch-dsh",
    "vendor\dsh-router-standard",
    "vendor\README.md",
    "vendor\dsh-router-standard.pin",
    "vendor\anysearch-dsh.pin"
    "vendor\core-plugins.pin.json"
  )) {
    $src = Join-Path $Root $item
    $dest = Join-Path $unpackedProduct $item
    if (-not (Test-Path $src)) { continue }
    $parent = Split-Path $dest
    New-Item -ItemType Directory -Force -Path $parent | Out-Null
    if ((Get-Item $src) -is [System.IO.DirectoryInfo]) {
      # Keep the same build-output exclusion as prepare-win-runtime.ps1.
      robocopy $src $dest /E /XJ /NFL /NDL /NJH /NJS /NP /XD (Join-Path $Root "bundles\project-plan\target") | Out-Null
      if ($LASTEXITCODE -ge 8) { throw "robocopy product $item failed: $LASTEXITCODE" }
    } else {
      Copy-Item -Force $src $dest
    }
  }
  if ($IncludeLicensedUniver) {
    & node (Join-Path $Root "scripts\installer-univer-lifecycle.mjs") verify-product $unpackedProduct --required
    if ($LASTEXITCODE -ne 0) { throw "unpacked licensed Univer verification failed" }
  } else {
    & node (Join-Path $Root "scripts\verify-unbundled-office.mjs") $unpackedProduct
    if ($LASTEXITCODE -ne 0) { throw "unpacked public Office release boundary failed" }
  }
  $retiredSkill = Join-Path $unpackedProduct "skills\j-space"
  if (Test-Path $retiredSkill) {
    Remove-Item -Recurse -Force $retiredSkill
    Write-Host "Removed retired skill $retiredSkill"
  }
  foreach ($retired in @(
    (Join-Path $unpackedProduct "vendor\dsh-genui"),
    (Join-Path $unpackedProduct "vendor\dsh-genui.pin")
  )) {
    if (Test-Path $retired) {
      Remove-Item -Recurse -Force $retired
      Write-Host "Removed retired $retired"
    }
  }
}
if ($IncludeLicensedUniver) {
  & node (Join-Path $Root "scripts\univer-public-release.mjs") assert-tree $unpackedProduct
  if ($LASTEXITCODE -ne 0) { throw "unpacked official Univer distribution is incomplete" }
} else {
  & node (Join-Path $Root "scripts\verify-unbundled-office.mjs") $unpackedProduct (Join-Path $unpacked "resources\runtime\deepseek-harness")
  if ($LASTEXITCODE -ne 0) { throw "unpacked Windows package contains an unexpected Office bundle" }
}
$unpackedCadViewer = Join-Path $unpackedProduct "bundles\tender-web\lib\cad-viewer"
if ($CadNativeCandidateSource) {
  & node (Join-Path $Root "scripts\cad-native-candidate.mjs") verify --root $Root --product $unpackedProduct
  if ($LASTEXITCODE -ne 0) { throw "Unpacked native CAD candidate verification failed" }
} else {
  Install-CadCleanRuntime $unpackedCadViewer "unpacked runtime"
  & node (Join-Path $Root "scripts\cad-host-clean-release.mjs") $unpackedProduct
  if ($LASTEXITCODE -ne 0) { throw "Unpacked CAD host decoder or its corresponding source differs from the reviewed build" }
  & node (Join-Path $Root "scripts\cad-browser-decoder-release.mjs") $unpackedProduct
  if ($LASTEXITCODE -ne 0) { throw "Unpacked CAD browser decoder binding verification failed" }
}
# ReuseUnpacked keeps the previous electron-builder asar. The NSIS filename
# and DisplayVersion come from this tree's package.json; app.getVersion()
# reads the asar. If those diverge, startup update check prompts for the
# same installer again.
node (Join-Path $Root "scripts\stamp-electron-asar-version.mjs") $unpacked $AppVersion
if ($LASTEXITCODE -ne 0) { throw "stamp electron asar version failed" }

$unpackedDsh = Join-Path $unpacked "resources\runtime\deepseek-harness"
node (Join-Path $Root "scripts\apply-runtime-overlays.mjs") $unpackedDsh $unpackedProduct
if ($LASTEXITCODE -ne 0) { throw "apply desktop runtime overlays on unpacked app failed" }
$unpackedNode = Join-Path $unpacked "resources\runtime\node\node.exe"
& $unpackedNode (Join-Path $Root "scripts\verify-dsh-runtime.mjs") $unpackedDsh $unpackedProduct --native
if ($LASTEXITCODE -ne 0) { throw "verify staged DSH runtime failed" }
node (Join-Path $Root "scripts\dsh-build-receipt.mjs") verify `
  --dsh $unpackedDsh --product $unpackedProduct --receipt (Join-Path $unpackedDsh $DshReceiptName)
if ($LASTEXITCODE -ne 0) { throw "verify unpacked DSH build receipt failed" }
$cleanupSource = Join-Path $Root "scripts\installer-remove-univer-tree.mjs"
$cleanupPacked = Join-Path $unpackedProduct "scripts\installer-remove-univer-tree.mjs"
if (-not (Test-Path -LiteralPath $cleanupPacked -PathType Leaf) -or
    (Get-FileHash -Algorithm SHA256 -LiteralPath $cleanupSource).Hash -ne
    (Get-FileHash -Algorithm SHA256 -LiteralPath $cleanupPacked).Hash) {
  throw "unpacked installer Office cleanup helper is missing or stale"
}

if ($DirOnly) {
  Write-Host "Unpacked app written under $unpacked"
  Get-Item (Join-Path $unpacked "$ExecutableName.exe") | Format-Table Name, Length, LastWriteTime
  return
}

# The 7z-payload installer is the only production line. electron-builder's NSIS
# unpacks ~60k files one by one through its LZMA stream (10+ minutes on real
# machines, 3.1.0 user report); the local setup.nsi ships one low-compression
# non-solid payload.7z that 7za extracts in bulk, then repairs dsh junctions.
Install-7zaSnlWrapper | Out-Null
$sevenZip = Find-PayloadSevenZip
Write-Host "payload 7za: $sevenZip"
$makensis = Find-Makensis
New-Item -ItemType Directory -Force -Path $nsisRoot | Out-Null
$bundled7za = Join-Path $nsisRoot "7za.exe"
if ((Resolve-Path $sevenZip).Path -ne (Resolve-Path -ErrorAction SilentlyContinue $bundled7za).Path) {
  Copy-Item -Force $sevenZip $bundled7za
}
Copy-Item -Force $NsisScript (Join-Path $nsisRoot "setup.nsi")
Copy-Item -Force $InstallerIcon (Join-Path $nsisRoot "app-icon.ico")
Copy-Item -Force $InstallerHeader (Join-Path $nsisRoot "installer-header.bmp")
$payload = Join-Path $nsisRoot "payload.7z"
if (Test-Path $payload) {
  try {
    Remove-Item -Force $payload
  } catch {
    $stale = Join-Path $nsisRoot ("payload.old-{0}.7z" -f (Get-Date -Format "yyyyMMdd-HHmmss"))
    Rename-Item -Force $payload $stale
    Write-Host "payload.7z in use; moved aside to $stale"
  }
}
Write-Host "Archiving payload.7z..."
$archiveLinks = Join-Path $nsisRoot "payload-link-exclusions.txt"
$manifest = Get-Content -Raw -LiteralPath (Join-Path $unpackedDsh ".agent-pi-links.json") | ConvertFrom-Json
if ($manifest.version -ne 1 -or -not $manifest.links.Count) { throw "Missing DSH link inventory for payload" }
$exclusions = foreach ($link in $manifest.links) {
  if ($link.from -notmatch '^(?:[^/\\:*?]+/)*[^/\\:*?]+$' -or $link.from -match '(?:^|/)\.{1,2}(?:/|$)') {
    throw "Unsafe DSH archive exclusion: $($link.from)"
  }
  "resources\runtime\deepseek-harness\" + $link.from.Replace('/', '\')
}
[IO.File]::WriteAllLines($archiveLinks, [string[]]$exclusions, [Text.UTF8Encoding]::new($false))
Push-Location $unpacked
# Exclude managed junctions; the installer re-creates them in its actual destination.
# -snl prevents traversing any unexpected link; the archive check below rejects it.
& $sevenZip a -t7z -mx=1 -md=1m -snl -snh -mtc=off -ms=off -bd -scsUTF-8 `
  "-x@$archiveLinks" $payload .
$archiveExit = $LASTEXITCODE
Pop-Location
if ($archiveExit -ne 0) { throw "7za archive failed: $archiveExit" }
$unexpectedLinks = & $sevenZip l -slt -ba $payload |
  Where-Object { $_ -match '^(?:Attributes = .*L|Symbolic Link = |Hard Link = )' } |
  Select-Object -First 1
if ($LASTEXITCODE -ne 0 -or $unexpectedLinks) { throw "Windows payload contains an unexpected link: $unexpectedLinks" }
if ($IncludeLicensedUniver) {
  $payloadVerifyBase = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
  $payloadVerifyRoot = Join-Path $payloadVerifyBase ("agent-pi-payload-univer-{0}" -f [guid]::NewGuid().ToString("N"))
  $payloadVerifyFull = [System.IO.Path]::GetFullPath($payloadVerifyRoot)
  if (-not $payloadVerifyFull.StartsWith($payloadVerifyBase, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "refusing to create payload verification directory outside TEMP: $payloadVerifyFull"
  }
  New-Item -ItemType Directory -Path $payloadVerifyFull | Out-Null
  try {
    Write-Host "Verifying licensed Office bytes from payload.7z..."
    & $sevenZip x -y -bd $payload ("-o{0}" -f $payloadVerifyFull) `
      "-ir!resources\runtime\node\node.exe" `
      "-ir!resources\runtime\node\*.dll" `
      "-ir!resources\runtime\product\scripts\*" `
      "-ir!resources\runtime\product\vendor\dsh-univer-office\*"
    if ($LASTEXITCODE -ne 0) { throw "licensed Office payload extraction failed: $LASTEXITCODE" }

    $payloadProduct = Join-Path $payloadVerifyFull "resources\runtime\product"
    $payloadNode = Join-Path $payloadVerifyFull "resources\runtime\node\node.exe"
    $payloadVerifier = Join-Path $payloadProduct "scripts\installer-univer-lifecycle.mjs"
    foreach ($required in @($payloadNode, $payloadVerifier, (Join-Path $payloadProduct "vendor\dsh-univer-office\package.json"))) {
      if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
        throw "licensed Office payload verification input missing: $required"
      }
    }
    foreach ($dll in @("msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll")) {
      $sourceDll = Join-Path $Root "vendor\msvc-runtime-x64\$dll"
      $packedDll = Join-Path (Split-Path -Parent $payloadNode) $dll
      if ((Get-FileHash -Algorithm SHA256 -LiteralPath $packedDll).Hash -ne (Get-FileHash -Algorithm SHA256 -LiteralPath $sourceDll).Hash) {
        throw "Packaged Visual C++ runtime differs from the bundled x64 library: $dll"
      }
    }
    & $payloadNode $payloadVerifier verify-product $payloadProduct --required
    if ($LASTEXITCODE -ne 0) { throw "licensed Office payload verification failed: $LASTEXITCODE" }
  } finally {
    if (Test-Path -LiteralPath $payloadVerifyFull) {
      $payloadVerifyItem = Get-Item -LiteralPath $payloadVerifyFull -Force
      $payloadVerifyResolved = (Resolve-Path -LiteralPath $payloadVerifyFull).Path.TrimEnd([System.IO.Path]::DirectorySeparatorChar)
      if (-not [string]::Equals($payloadVerifyResolved, $payloadVerifyFull.TrimEnd([System.IO.Path]::DirectorySeparatorChar), [System.StringComparison]::OrdinalIgnoreCase) -or
          -not $payloadVerifyResolved.StartsWith($payloadVerifyBase, [System.StringComparison]::OrdinalIgnoreCase) -or
          (($payloadVerifyItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) -or
          $payloadVerifyItem.Name -notmatch '^agent-pi-payload-univer-[0-9a-f]{32}$') {
        throw "refusing to remove unexpected payload verification directory: $payloadVerifyResolved"
      }
      Remove-Item -LiteralPath $payloadVerifyResolved -Recurse -Force
    }
  }
}
Push-Location $nsisRoot
$nsisArgs = @('/V2', "/DAPP_VERSION=$AppVersion", "/DINSTALLER_NAME=$InstallerName", '/DAPP_ICON=app-icon.ico', '/DINSTALLER_HEADER=installer-header.bmp',
  "/DPRODUCT_NAME=$ProductName", "/DPRODUCT_ID=$ProductId", "/DPRODUCT_EXE=$ExecutableName", "/DPRODUCT_ARTIFACT=$ArtifactStem",
  "/DPRODUCT_USER_DATA=$ProductUserData", "/DPRODUCT_EDITION=$ProductEdition",
  "/DUNINST_KEY=Software\Microsoft\Windows\CurrentVersion\Uninstall\$ProductUninstallKey")
if ($IncludeLicensedUniver) { $nsisArgs += '/DINCLUDE_LICENSED_UNIVER=1' }
if ($CadNativeCandidateSource) { $nsisArgs += '/DINCLUDE_NATIVE_CAD=1' }
& $makensis @nsisArgs "setup.nsi"
$nsisExit = $LASTEXITCODE
Pop-Location
if ($nsisExit -ne 0) { throw "makensis failed: $nsisExit" }
$installer = Join-Path $nsisRoot $InstallerName

if (-not (Test-Path $installer)) {
  throw "installer missing: $installer"
}

$releaseDir = Join-Path $Root "release"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$published = Join-Path $releaseDir $InstallerName
try {
  Copy-Item -Force $installer $published
} catch {
  # A concurrent reader (uploader, antivirus) can hold the target; the
  # canonical artifact under dist-nsis is already complete either way.
  Write-Warning "publish copy failed ($($_.Exception.Message)); use $installer"
  $published = $installer
}

$checksumPath = Join-Path $releaseDir "$InstallerName.sha256"
$installerHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $published).Hash
[IO.File]::WriteAllText(
  $checksumPath,
  "$installerHash  $InstallerName`n",
  [Text.Encoding]::ASCII
)

$windowsBuildReceipt = Join-Path $releaseDir "$InstallerName.build.json"
$windowsReceiptScript = Join-Path $Root "scripts\windows-build-receipt.mjs"
$cadReceiptArgs = @("--cad-runtime", $unpackedCadViewer, "--cad-source", $CadSourceArchive)
if ($CadNativeCandidateSource) {
  $windowsBuildReceipt = Join-Path $releaseDir "$InstallerName.candidate.json"
  $windowsReceiptScript = Join-Path $Root "scripts\windows-cad-candidate-receipt.mjs"
  $cadReceiptArgs = @("--cad-native-product", $unpackedProduct)
}
& node $windowsReceiptScript create `
  --root $Root `
  --installer $published `
  --payload $payload `
  @cadReceiptArgs `
  --dsh-receipt (Join-Path $unpackedDsh $DshReceiptName) `
  --receipt $windowsBuildReceipt
if ($LASTEXITCODE -ne 0) { throw "Windows build receipt generation failed: $LASTEXITCODE" }
& node $windowsReceiptScript verify `
  --root $Root `
  --installer $published `
  --payload $payload `
  @cadReceiptArgs `
  --dsh-receipt (Join-Path $unpackedDsh $DshReceiptName) `
  --receipt $windowsBuildReceipt
if ($LASTEXITCODE -ne 0) { throw "Windows build receipt verification failed: $LASTEXITCODE" }

Write-Host "Installer written:"
Get-Item $published | Format-Table FullName, @{ N = "MB"; E = { [math]::Round($_.Length / 1MB, 1) } }, LastWriteTime
Write-Host "SHA256 written: $checksumPath"
Write-Host "Build receipt written: $windowsBuildReceipt"
