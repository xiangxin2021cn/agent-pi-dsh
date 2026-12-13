import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { dshBuildCommands, dshBuildReceiptSchema, verifyDshBuildReceipt } from './dsh-build-receipt.mjs'
import { expectedDshCommit, expectedDshVersion } from './verify-dsh-runtime.mjs'
import { stageRuntime } from './installer-stage-runtime.mjs'

const repository = fileURLToPath(new URL('..', import.meta.url))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const nsisString = value => String(value).replaceAll('$', () => '$$').replaceAll('"', '$\\"')
const sourcePaths = ['package.json', 'packages/core/tools/package.json', 'packages/llm/llm/package.json', 'vendor/cordis/package.json'].sort()
const artifactPaths = ['apps/cli/lib/bin.js', 'apps/web/dist/index.html', 'packages/core/tools/lib/index.js', 'packages/llm/llm/lib/index.js', 'vendor/cordis/lib/index.js'].sort()
const nativeManaged = [
  ['bundles/tender-host/node_modules', '@mlightcad/libredwg-web/libredwg-web.wasm', '.agent-pi-previous-cad-node-modules'],
  ['bundles/tender-host/lib/cad-decoder', 'libredwg-web.wasm', '.agent-pi-previous-cad-decoder'],
  ['bundles/tender-host/lib/cad-native', 'stale-native-only.dll', '.agent-pi-previous-cad-native'],
  ['bundles/tender-web/lib/cad-viewer', 'workers/libredwg-web.wasm', '.agent-pi-previous-cad-viewer'],
  ['bundles/engineering-bim/runtime', 'python/old-cgal-only.dll', '.agent-pi-previous-bim-runtime'],
]

function write(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

function run(binary, args, cwd, log) {
  const result = spawnSync(binary, args, { cwd, windowsHide: true, encoding: 'utf8', timeout: 120000, maxBuffer: 2 * 1024 * 1024 })
  if (log) write(log, `${result.stdout || ''}\n${result.stderr || ''}`)
  assert.ifError(result.error)
  return result
}

function instrumentProduction(source) {
  // Keep production branching and commands; only isolate scratch paths and
  // suppress interactive failure UI in this fixture-only executable.
  return source.replaceAll('$PLUGINSDIR', '$ProbePluginsDir')
    .replace(/^\s*MessageBox[^\r\n]*$/gm, '    DetailPrint "Fixture failure: interactive message suppressed"')
    .replace(/^\s*Abort\s*$/gm, '    Quit')
}

async function exerciseUpgradeStages(t, nativeOnly = false) {
  const base = join(repository, '.codex-temp')
  mkdirSync(base, { recursive: true })
  const fixture = mkdtempSync(join(realpathSync(base), 'installer-upgrade-stages-'))
  t.after(() => {
    assert.equal(realpathSync(fixture), fixture)
    assert.ok(fixture.startsWith(realpathSync(base) + sep))
    rmSync(fixture, { recursive: true, force: true })
  })
  const compiler = [process.env.MAKENSIS, process.env.NSIS_HOME && join(process.env.NSIS_HOME, 'makensis.exe'), process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'NSIS/makensis.exe'), process.env.ProgramFiles && join(process.env.ProgramFiles, 'NSIS/makensis.exe')].find(path => path && existsSync(path))
  const archiver = [process.env.AGENT_PI_TEST_7ZA, join(repository, 'apps/desktop/dist-nsis/7za.exe'), process.env.ProgramFiles && join(process.env.ProgramFiles, '7-Zip/7z.exe')].find(path => path && existsSync(path) && statSync(path).size > 102400)
  assert.ok(compiler, 'makensis.exe is required')
  assert.ok(archiver, 'A full 7za/7z executable is required; set AGENT_PI_TEST_7ZA when no packaged copy exists')
  const source = join(fixture, 'payload-source')
  const dshRelative = 'resources/runtime/deepseek-harness'
  const productRelative = 'resources/runtime/product'
  const payloadDsh = join(source, dshRelative)
  const payloadProduct = join(source, productRelative)
  for (const path of sourcePaths) write(join(payloadDsh, path), path === 'package.json' ? JSON.stringify({ version: expectedDshVersion }) : `new manifest ${path}\n`)
  for (const path of artifactPaths) write(join(payloadDsh, path), `new artifact ${path}\n`)
  write(join(payloadProduct, 'DSH_PIN'), expectedDshCommit)
  for (const name of ['installer-remove-univer-tree.mjs', 'installer-stage-runtime.mjs', 'repair-dsh-links.mjs', 'dsh-build-receipt.mjs', 'dsh-runtime-file-policy.json']) {
    write(join(payloadProduct, 'scripts', name), readFileSync(join(repository, 'scripts', name)))
  }
  // The receipt runs against real bytes. The probe supplies a small stand-in
  // for the separate facade import check, whose runtime is tested independently.
  write(join(payloadProduct, 'scripts/verify-dsh-runtime.mjs'), `
import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
export const expectedDshCommit = ${JSON.stringify(expectedDshCommit)}
export const expectedDshVersion = ${JSON.stringify(expectedDshVersion)}
if (process.argv[4] === '--workspace-typert') {
  const dsh = process.argv[2]
  if (!existsSync(join(dsh, 'node_modules/tools')) ||
      realpathSync(join(dsh, 'node_modules/tools')) !== realpathSync(join(dsh, 'packages/core/tools')) ||
      existsSync(join(dsh, '.fixture-workspace-typert-failure'))) process.exit(1)
}
`)
  write(join(source, 'resources/runtime/node/node.exe'), readFileSync(process.execPath))
  for (const name of ['msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll']) {
    copyFileSync(join(repository, 'vendor/msvc-runtime-x64', name), join(source, 'resources/runtime/node', name))
  }
  write(join(source, 'agent-pi-DSH.exe'), 'new app executable')
  write(join(source, 'resources/app.asar'), 'new app archive')
  write(join(payloadDsh, 'node_modules/.pnpm/production/package.json'), 'new production dependency')
  write(join(payloadDsh, '.agent-pi-links.json'), JSON.stringify({
    version: 1,
    links: [
      { from: 'node_modules/tools', to: './tools-actual' },
      { from: 'node_modules/tools-actual', to: '../packages/core/tools' },
    ],
  }))
  write(join(payloadProduct, 'vendor/dsh-univer-office/lib/client.js'), 'new Office client')
  if (nativeOnly) {
    for (const path of ['bundles/tender-host/node_modules/current-dependency.txt', 'bundles/tender-host/lib/cad-native/AgentPiCadNative.exe',
      'bundles/tender-web/lib/cad-viewer/index.html', 'bundles/engineering-bim/runtime/python/current-occt-only.dll']) write(join(payloadProduct, path), 'new native candidate fixture')
    // The real native/BIM cold verifiers run separately. These stand-ins keep
    // the production NSIS commands and test that failed admission rolls back.
    write(join(payloadProduct, 'scripts/cad-native-candidate.mjs'), `import {appendFileSync,existsSync} from 'node:fs'; import {join,resolve} from 'node:path';
const p=resolve(process.argv[4]||''); if(process.argv[2]!=='verify'||process.argv[3]!=='--product')process.exit(71);
appendFileSync(join(p,'.native-validation-calls'),'cad\\n');
if(!existsSync(join(p,'bundles/tender-host/lib/cad-native/AgentPiCadNative.exe'))||!existsSync(join(p,'bundles/tender-web/lib/cad-viewer/index.html'))||
existsSync(join(p,'bundles/tender-host/lib/cad-decoder'))||existsSync(join(p,'bundles/tender-host/node_modules/@mlightcad/libredwg-web'))||
existsSync(join(p,'bundles/tender-web/lib/cad-viewer/workers/libredwg-web.wasm'))||existsSync(join(p,'.fixture-cad-failure')))process.exit(72);
`)
    write(join(payloadProduct, 'scripts/verify-bim-runtime.mjs'), `import {appendFileSync,existsSync} from 'node:fs'; import {join,resolve} from 'node:path';
const p=resolve(process.argv[3]||''); if(process.argv[2]!=='--product')process.exit(73); appendFileSync(join(p,'.native-validation-calls'),'bim\\n');
if(!existsSync(join(p,'bundles/engineering-bim/runtime/python/current-occt-only.dll'))||existsSync(join(p,'bundles/engineering-bim/runtime/python/old-cgal-only.dll'))||existsSync(join(p,'.fixture-bim-failure')))process.exit(74);
`)
  }
  const entry = path => ({ path, bytes: statSync(join(payloadDsh, path)).size, sha256: hash(readFileSync(join(payloadDsh, path))) })
  const receipt = { schemaVersion: dshBuildReceiptSchema, kind: 'agent-pi-dsh-official-build', dshCommit: expectedDshCommit, dshVersion: expectedDshVersion, dshPin: expectedDshCommit, buildCommands: dshBuildCommands, sourceFiles: sourcePaths.map(entry), artifacts: artifactPaths.map(entry) }
  write(join(payloadDsh, 'DSH-BUILD-RECEIPT.json'), JSON.stringify(receipt))
  const payload = join(fixture, 'payload.7z')
  const archived = run(archiver, ['a', '-t7z', '-mx=1', '-ms=off', '-bd', payload, '.'], source, join(fixture, 'archive.log'))
  assert.equal(archived.status, 0, archived.stderr)
  const missingHelperPayload = join(fixture, 'missing-helper.7z')
  copyFileSync(payload, missingHelperPayload)
  const removed = run(archiver, ['d', '-bd', missingHelperPayload, 'resources/runtime/product/scripts/installer-remove-univer-tree.mjs'], fixture)
  assert.equal(removed.status, 0, removed.stderr)

  const setup = readFileSync(new URL('./nsis/setup.nsi', import.meta.url), 'utf8')
  const identityDefines = ['APP_VERSION', 'PRODUCT_NAME', 'PRODUCT_EXE', 'PRODUCT_ID', 'PRODUCT_EDITION', 'INSTALL_ROOT_RECEIPT', 'INSTALL_ROOT_RECEIPT_SECTION'].map(name => {
    const line = setup.match(new RegExp(`^[ \\t]*!define ${name} [^\\r\\n]+$`, 'm'))?.[0]
    assert.ok(line, `missing production define ${name}`)
    return line
  }).join('\n')
  const functions = ['ValidateInstallRoot', 'EnsureInstallRootReceipt', 'PrepareUniverCleanup', 'StageAppAsar', 'StageUniverVendor', 'StageManagedRuntime', 'RollbackManagedRuntime', 'RollbackUniverVendor', 'RollbackAppAsar', 'CommitUniverVendor', 'CommitManagedRuntime', 'CompleteVerifiedRuntime'].map(name => {
    const body = setup.match(new RegExp(`Function ${name}\\r?\\n[\\s\\S]*?\\r?\\nFunctionEnd`))?.[0]
    assert.ok(body, `missing production function ${name}`)
    return instrumentProduction(body)
  }).join('\n')
  const gate = setup.match(/  DetailPrint "Verifying installed DeepSeek Harness build receipt\.\.\."[\s\S]*?  installed_runtime_verified:\r?\n  SetOutPath "\$INSTDIR"/)?.[0]
  assert.ok(gate, 'missing production final receipt gate')
  assert.match(gate, /verify-installed/)
  assert.match(gate, /--workspace-typert/)
  const cases = [
    { name: 'normal-upgrade', interrupted: false, fault: false, missingHelper: false, exitCode: 0 },
    { name: 'obsolete-plugin-detail', staleDetail: true, exitCode: 0 },
    { name: 'interrupted-upgrade', interrupted: true, fault: false, missingHelper: false, exitCode: 0 },
    { name: 'legacy-without-root-receipt', legacy: true, interrupted: false, fault: false, missingHelper: false, exitCode: 0 },
    { name: 'legacy-interrupted-before-dependencies', legacy: true, interruptBeforeDeps: true, interrupted: false, fault: false, missingHelper: false, exitCode: 0 },
    { name: 'interrupted-runtime-upgrade', interruptedRuntime: true, interrupted: false, fault: false, missingHelper: false, exitCode: 0 },
    ...['marker', 'partial-dependencies', 'Office', 'archive'].map(resumeCommit => ({ name: `resume-verified-${resumeCommit}`, resumeCommit, interrupted: false, fault: false, missingHelper: false, exitCode: 0 })),
    { name: 'damaged-after-cleanup', interrupted: false, fault: true, missingHelper: false, exitCode: 10 },
    { name: 'workspace-definition-dependency-failure', typertFault: true, exitCode: 10 },
    { name: 'missing-trusted-helper', interrupted: false, fault: false, missingHelper: true, exitCode: 9 },
    { name: 'native-cad-bim-upgrade', native: true, exitCode: 0 },
    { name: 'native-cad-gate-failure', native: true, cadFault: true, exitCode: 10 },
    { name: 'native-bim-gate-failure', native: true, bimFault: true, exitCode: 10 },
    { name: 'native-interrupted-upgrade', native: true, interruptedNative: true, exitCode: 0 },
  ]
  for (const item of cases.filter(item => !!item.native === nativeOnly)) await t.test(item.name, () => {
    const area = join(fixture, item.name)
    const install = join(area, item.legacy ? 'Agent Pi DSH' : 'install with spaces')
    const dsh = join(install, dshRelative)
    const product = join(install, productRelative)
    const current = join(product, 'vendor/dsh-univer-office')
    const previous = join(product, 'vendor/.agent-pi-univer-previous')
    const plugins = join(area, 'probe-plugins')
    mkdirSync(plugins, { recursive: true })
    if (item.typertFault) write(join(dsh, '.fixture-workspace-typert-failure'), 'fixture')
    write(join(install, 'agent-pi-DSH.exe'), 'old app executable')
    write(join(install, 'resources/app.asar'), 'old app archive')
    if (!item.legacy) write(join(install, '.agent-pi-install-root.ini'), `[AgentPiDSH]\nSchema=1\nProduct=do.agentpi.dsh\nInstallLocation=${resolve(install)}\n`)
    for (const path of [...sourcePaths, ...artifactPaths]) write(join(dsh, path), `old ${path}\n`)
    write(join(dsh, 'packages/retired/source.ts'), 'old unused source\n')
    write(join(dsh, 'packages/retired/lib/index.js'), 'old unused artifact\n')
    if (item.staleDetail) {
      write(join(dsh, 'packages/core/tools/locale/retired.json'), '{"meta":{"detail":"docs/retired.md"}}\n')
    }
    const oldDev = join(dsh, 'node_modules/.pnpm/dev-only/package.json')
    const oldBuild = join(product, 'bundles/project-plan/target/lib/redundant.jar')
    write(oldDev, 'old dev dependency')
    write(oldBuild, 'old redundant JAR')
    const sentinels = [join(install, 'user-notes.txt'), join(product, 'knowledge/user-template.docx'), join(product, 'bundles/project-plan/runtime/lib/required.jar'), join(area, 'original-project/drawing.dwg'), join(area, 'profile/plugins/customer/keep.txt')]
    for (const path of sentinels) write(path, path)
    const oldManagedFiles = []
    if (item.native) {
      for (const [path, file] of nativeManaged) {
        if (path.endsWith('/cad-native') && !item.interruptedNative) continue
        const original = join(product, path, file)
        write(original, `old managed ${path}`)
        oldManagedFiles.push(original)
      }
      symlinkSync(dirname(sentinels.at(-1)), join(product, 'bundles/engineering-bim/runtime/external-user-runtime'), 'junction')
      if (item.cadFault) write(join(product, '.fixture-cad-failure'), 'fixture')
      if (item.bimFault) write(join(product, '.fixture-bim-failure'), 'fixture')
      if (item.interruptedNative) {
        stageRuntime(install, 'stage', { nativeCad: true })
        write(join(dsh, 'node_modules/.pnpm/partial/package.json'), 'interrupted dependency')
        write(join(product, 'bundles/tender-host/lib/cad-native/partial.dll'), 'unverified partial native file')
      }
    }
    symlinkSync(dirname(sentinels.at(-1)), join(dsh, 'node_modules/external-profile'), 'junction')
    symlinkSync(join(dsh, 'node_modules'), join(dsh, 'node_modules/cycle'), 'junction')
    if (item.interruptedRuntime) {
      stageRuntime(install, 'stage')
      write(join(dsh, 'node_modules/.pnpm/partial/package.json'), 'interrupted new dependency')
      write(join(install, '.agent-pi-runtime-upgrade.json.new'), '{"schemaVersion":')
    }
    // The old runtime deliberately has no Node and an unusable cleanup helper.
    // PrepareUniverCleanup must obtain both from the incoming payload.
    write(join(product, 'scripts/installer-remove-univer-tree.mjs'), 'throw new Error("old helper must not execute")\n')
    for (const tree of item.interrupted ? [current, previous] : [current]) {
      write(join(tree, 'package.json'), tree === previous ? 'previous preserved plugin' : 'old current plugin')
      for (const [name, relative] of [['dsh-tools', 'packages/core/tools'], ['dsh-llm', 'packages/llm/llm'], ['cordis', 'vendor/cordis']]) {
        const target = join(dsh, relative)
        const dest = join(tree, 'node_modules/@deepseek-ai', name)
        assert.ok(resolve(dest).startsWith(fixture + sep) && realpathSync(target).startsWith(fixture + sep))
        mkdirSync(dirname(dest), { recursive: true })
        symlinkSync(target, dest, 'junction')
      }
    }
    if (item.resumeCommit) {
      for (const path of [...sourcePaths, ...artifactPaths]) copyFileSync(join(payloadDsh, path), join(dsh, path))
      stageRuntime(install, 'stage')
      write(join(dsh, 'node_modules/.pnpm/production/package.json'), 'previous verified dependency')
      renameSync(current, previous)
      write(join(current, 'package.json'), 'previous verified Office')
      renameSync(join(install, 'resources/app.asar'), join(install, 'resources/app.asar.old'))
      write(join(install, 'resources/app.asar'), 'previous verified archive')
      const journal = join(install, '.agent-pi-runtime-upgrade.json')
      const state = JSON.parse(readFileSync(journal))
      writeFileSync(`${journal}.new`, JSON.stringify({ ...state, phase: 'committing' }))
      renameSync(`${journal}.new`, journal)
      // Persist exactly the filesystem states left by each interruption point;
      // the actual production NSIS Prepare function must complete them before
      // it may stage another app archive, Office tree, or dependency closure.
      if (item.resumeCommit !== 'marker') rmSync(join(install, 'resources/runtime/.agent-pi-previous-dsh-node-modules'), { recursive: true })
      if (['Office', 'archive'].includes(item.resumeCommit)) {
        rmSync(join(install, 'resources/runtime/.agent-pi-previous-project-plan-target'), { recursive: true })
        rmSync(previous, { recursive: true })
      }
      if (item.resumeCommit === 'archive') rmSync(join(install, 'resources/app.asar.old'))
    }
    const physicalFiles = [...sourcePaths, ...artifactPaths].map(path => join(dsh, path))
    const oldHashes = physicalFiles.map(file => hash(readFileSync(file)))
    const newHashes = [...sourcePaths, ...artifactPaths].map(path => hash(readFileSync(join(payloadDsh, path))))
    const audit = join(area, 'audit.mjs')
    const snapshots = join(area, 'snapshots.json')
    write(audit, `import fs from 'node:fs'\nimport {createHash} from 'node:crypto'\nconst file=${JSON.stringify(snapshots)}\nconst data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):[]\nconst read=path=>fs.existsSync(path)?fs.readFileSync(path,'utf8'):null\ndata.push({phase:process.argv[2],hashes:${JSON.stringify(physicalFiles)}.map(path=>fs.existsSync(path)?createHash('sha256').update(fs.readFileSync(path)).digest('hex'):null),current:fs.existsSync(${JSON.stringify(current)}),previous:fs.existsSync(${JSON.stringify(previous)}),archive:read(${JSON.stringify(join(install, 'resources/app.asar'))}),archiveBackup:fs.existsSync(${JSON.stringify(join(install, 'resources/app.asar.old'))}),dependency:read(${JSON.stringify(join(dsh, 'node_modules/.pnpm/production/package.json'))}),office:read(${JSON.stringify(join(current, 'package.json'))}),journal:fs.existsSync(${JSON.stringify(join(install, '.agent-pi-runtime-upgrade.json'))})})\nfs.writeFileSync(file,JSON.stringify(data))\n`)
    copyFileSync(archiver, join(plugins, '7za.exe'))
    // Full 7z uses a sibling DLL; the packaged 7za does not need one.
    if (existsSync(join(dirname(archiver), '7z.dll'))) copyFileSync(join(dirname(archiver), '7z.dll'), join(plugins, '7z.dll'))
    copyFileSync(item.missingHelper ? missingHelperPayload : payload, join(plugins, 'payload.7z'))
    const checkpoint = phase => `nsExec::ExecToLog '"$ProbePluginsDir\\node.exe" "${audit}" "${phase}"'\nPop $0\nStrCmp $0 "0" +2\nAbort`
    const recovered = item.resumeCommit ? checkpoint('after-resume') : ''
    const interruptedArchive = item.interruptBeforeDeps ? `IfFileExists "$INSTDIR\\.fixture-archive-interrupted" archive_retry\nFileOpen $9 "$INSTDIR\\.fixture-archive-interrupted" w\nFileWrite $9 "interrupted"\nFileClose $9\nSetErrorLevel 42\nQuit\narchive_retry:` : ''
    const fault = item.fault ? `Delete "${nsisString(join(dsh, 'packages/core/tools/lib/index.js'))}"` : ''
    const binary = join(area, 'upgrade-probe.exe')
    const probe = join(area, 'upgrade-probe.nsi')
    write(probe, `Unicode true\nName "Isolated production upgrade stage probe"\nRequestExecutionLevel user\nSilentInstall silent\nAutoCloseWindow true\n!include "LogicLib.nsh"\n!include "FileFunc.nsh"\nOutFile "${nsisString(binary)}"\nVar ProbePluginsDir\n${identityDefines}\n${item.native ? '!define INCLUDE_NATIVE_CAD 1' : ''}\n${functions}\nSection\nStrCpy $INSTDIR "${nsisString(install)}"\nStrCpy $ProbePluginsDir "${nsisString(plugins)}"\nCall ValidateInstallRoot\nCall PrepareUniverCleanup\n${recovered}\nCall EnsureInstallRootReceipt\nCall StageAppAsar\n${interruptedArchive}\nCall StageUniverVendor\nCall StageManagedRuntime\n${checkpoint('after-stage')}\nnsExec::ExecToLog '"$ProbePluginsDir\\7za.exe" x -y -aoa -bd "$ProbePluginsDir\\payload.7z" "-o$INSTDIR"'\nPop $0\nStrCmp $0 "0" overlay_ok\nSetErrorLevel 3\nQuit\noverlay_ok:\n${checkpoint('after-overlay')}\nSetOutPath "$INSTDIR\\resources\\runtime"\nnsExec::ExecToLog '"$ProbePluginsDir\\node.exe" "product\\scripts\\repair-dsh-links.mjs" repair "deepseek-harness"'\nPop $0\nStrCmp $0 "0" +3\nSetErrorLevel 7\nQuit\n${fault}\n${instrumentProduction(gate)}\nCall CompleteVerifiedRuntime\n${checkpoint('after-cleanup')}\nFileOpen $9 "$OUTDIR\\finalized.txt" w\nFileWrite $9 "verified"\nFileClose $9\nSectionEnd\n`)
    // No production Install/Uninstall section, registry, shortcuts, process
    // termination, user profile, or application startup enters this probe.
    const compile = run(compiler, ['/V2', '/INPUTCHARSET', 'UTF8', probe], area, join(area, 'compiler.log'))
    assert.equal(compile.status, 0, `${compile.stdout}\n${compile.stderr}`)
    if (item.interruptBeforeDeps) {
      const interrupted = run(binary, [], area, join(area, 'interrupted.log'))
      assert.equal(interrupted.status, 42)
      assert.equal(existsSync(join(install, '.agent-pi-install-root.ini')), true)
      assert.equal(existsSync(join(install, 'resources/app.asar')), false)
      assert.equal(readFileSync(join(install, 'resources/app.asar.old'), 'utf8'), 'old app archive')
      assert.equal(readFileSync(oldDev, 'utf8'), 'old dev dependency')
      assert.equal(readFileSync(join(current, 'package.json'), 'utf8'), 'old current plugin')
    }
    const result = run(binary, [], area, join(area, 'run.log'))
    assert.equal(result.status, item.exitCode, result.stderr)
    if (item.missingHelper) {
      assert.deepEqual(physicalFiles.map(file => hash(readFileSync(file))), oldHashes)
      assert.equal(existsSync(current), true)
      assert.equal(existsSync(previous), false)
      assert.equal(existsSync(snapshots), false)
    } else {
      const stages = JSON.parse(readFileSync(snapshots))
      if (item.resumeCommit) {
        const resumed = stages.shift()
        assert.equal(resumed.phase, 'after-resume')
        assert.deepEqual(resumed.hashes, oldHashes, 'resume must preserve the already verified current source and artifacts')
        assert.equal(resumed.archive, 'previous verified archive')
        assert.equal(resumed.dependency, 'previous verified dependency')
        assert.equal(resumed.office, 'previous verified Office')
        assert.equal(resumed.archiveBackup, false)
        assert.equal(resumed.previous, false)
        assert.equal(resumed.journal, false)
      }
      assert.deepEqual(stages.map(stage => stage.phase), item.fault || item.typertFault || item.cadFault || item.bimFault ? ['after-stage', 'after-overlay'] : ['after-stage', 'after-overlay', 'after-cleanup'])
      assert.deepEqual(stages[0].hashes, oldHashes, 'staging must preserve old shared peers before overlay')
      assert.equal(stages[0].current, false)
      assert.equal(stages[0].previous, true)
      assert.deepEqual(stages[1].hashes, newHashes, 'the real archive overlay must install the declared current bytes')
      if (!(item.fault || item.typertFault || item.cadFault || item.bimFault)) {
        assert.deepEqual(stages[2].hashes, newHashes, 'production backup cleanup must preserve newly overlaid shared peers')
        assert.equal(stages[2].previous, false)
      }
    }
    assert.equal(existsSync(join(install, 'finalized.txt')), item.exitCode === 0)
    if (item.exitCode === 0) {
      const options = { dshRoot: dsh, productRoot: product, receiptPath: join(dsh, 'DSH-BUILD-RECEIPT.json') }
      assert.doesNotThrow(() => verifyDshBuildReceipt({ ...options, installed: true }))
      assert.throws(() => verifyDshBuildReceipt(options),
        item.staleDetail ? /Plugin detail file missing.*retired\.md/ : /inventory length mismatch/)
      assert.equal(readFileSync(join(dsh, 'packages/retired/source.ts'), 'utf8'), 'old unused source\n')
      assert.equal(existsSync(oldDev), false)
      assert.equal(existsSync(oldBuild), false)
      assert.equal(existsSync(join(dsh, 'node_modules/.pnpm/partial')), false)
      assert.equal(existsSync(join(install, 'resources/runtime/.agent-pi-previous-dsh-node-modules')), false)
      assert.equal(existsSync(join(install, 'resources/runtime/.agent-pi-previous-project-plan-target')), false)
      assert.equal(readFileSync(join(product, 'vendor/dsh-univer-office/lib/client.js'), 'utf8'), 'new Office client')
      assert.equal(realpathSync(join(dsh, 'node_modules/tools')), realpathSync(join(dsh, 'packages/core/tools')))
    } else if (item.fault || item.typertFault || item.cadFault || item.bimFault) {
      assert.equal(readFileSync(oldDev, 'utf8'), 'old dev dependency')
      assert.equal(readFileSync(oldBuild, 'utf8'), 'old redundant JAR')
      assert.equal(readFileSync(join(install, 'resources/app.asar'), 'utf8'), 'old app archive')
      assert.equal(readFileSync(join(current, 'package.json'), 'utf8'), 'old current plugin')
    }
    if (item.native) {
      assert.equal(readFileSync(join(product, '.native-validation-calls'), 'utf8'), item.cadFault ? 'cad\n' : 'cad\nbim\n')
      for (const [, , backup] of nativeManaged) assert.equal(existsSync(join(install, 'resources', backup)), false)
      for (const file of oldManagedFiles) assert.equal(existsSync(file), item.exitCode !== 0, file)
      assert.equal(existsSync(join(product, 'bundles/tender-host/lib/cad-native/partial.dll')), false)
      if (item.exitCode === 0) assert.equal(readFileSync(join(product, 'bundles/engineering-bim/runtime/python/current-occt-only.dll'), 'utf8'), 'new native candidate fixture')
      else assert.equal(existsSync(join(product, 'bundles/engineering-bim/runtime/python/current-occt-only.dll')), false)
    }
    for (const path of sentinels) assert.equal(readFileSync(path, 'utf8'), path)
  })
}

test('production NSIS upgrade stages preserve shared peers and gate the final installed receipt', {
  skip: process.platform !== 'win32' && 'Production NSIS upgrade stages require Windows', timeout: 180000,
}, t => exerciseUpgradeStages(t))

test('explicit native NSIS upgrades replace old CAD and BIM transactionally and reject failed installed gates', {
  skip: process.platform !== 'win32' && 'Production NSIS upgrade stages require Windows', timeout: 180000,
}, t => exerciseUpgradeStages(t, true))

test('production NSIS Office gate rejects missing helpers, failing verification, and process launch errors', {
  skip: process.platform !== 'win32' && 'Production NSIS Office gate requires Windows',
  timeout: 120000,
}, async (t) => {
  const base = join(repository, '.codex-temp')
  mkdirSync(base, { recursive: true })
  const fixture = mkdtempSync(join(realpathSync(base), 'installer-office-gate-'))
  t.after(() => {
    assert.equal(realpathSync(fixture), fixture)
    assert.ok(fixture.startsWith(realpathSync(base) + sep))
    rmSync(fixture, { recursive: true, force: true })
  })
  const compiler = [process.env.MAKENSIS, process.env.NSIS_HOME && join(process.env.NSIS_HOME, 'makensis.exe'), process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'NSIS/makensis.exe'), process.env.ProgramFiles && join(process.env.ProgramFiles, 'NSIS/makensis.exe')].find(path => path && existsSync(path))
  assert.ok(compiler, 'makensis.exe is required')
  const setup = readFileSync(new URL('./nsis/setup.nsi', import.meta.url), 'utf8')
  const workingDirectory = setup.match(/DetailPrint "Repairing DeepSeek Harness plugin links\.\.\."\s+(SetOutPath [^\r\n]+)/)?.[1]
  const gate = setup.match(/  DetailPrint "Verifying dsh-univer-office install boundary\.\.\."[\s\S]*?  univer_verify_ok:/)?.[0]
  assert.ok(workingDirectory && gate, 'missing production Office gate or its inherited runtime working directory')
  // Observe the actual nsExec return value without changing its production branch.
  const observedGate = instrumentProduction(gate).replace('  Pop $0', '  Pop $0\n  FileOpen $9 "$INSTDIR\\status.txt" w\n  FileWrite $9 "$0"\n  FileClose $9')
  const cases = [
    { name: 'success', helper: true, node: true, helperExit: 0, exitCode: 0, status: '0' },
    { name: 'missing-helper', helper: false, node: true, helperExit: 0, exitCode: 8, status: '1' },
    { name: 'verification-failed', helper: true, node: true, helperExit: 37, exitCode: 8, status: '37' },
    { name: 'launch-error', helper: true, node: false, helperExit: 0, exitCode: 8, status: 'error' },
  ]
  for (const item of cases) await t.test(item.name, () => {
    const area = join(fixture, item.name)
    const install = join(area, 'install with spaces')
    const runtime = join(install, 'resources/runtime')
    const plugins = join(area, 'trusted-plugins')
    const invocation = join(area, 'invocation.json')
    mkdirSync(runtime, { recursive: true })
    mkdirSync(plugins, { recursive: true })
    assert.ok(realpathSync(install).startsWith(fixture + sep) && realpathSync(plugins).startsWith(fixture + sep))
    if (item.node) copyFileSync(process.execPath, join(plugins, 'node.exe'))
    if (item.helper) write(join(runtime, 'product/scripts/installer-univer-lifecycle.mjs'), `import fs from 'node:fs'\nfs.writeFileSync(${JSON.stringify(invocation)}, JSON.stringify({cwd:process.cwd(),execPath:process.execPath,args:process.argv.slice(2)}))\nprocess.exitCode=${item.helperExit}\n`)
    const sentinel = join(area, 'untouched.txt')
    write(sentinel, 'unrelated fixture state')
    const rollbackFunctions = ['RollbackUniverVendor', 'RollbackAppAsar'].map(name => `Function ${name}\nFileOpen $9 "$INSTDIR\\${name}.txt" w\nFileWrite $9 "rollback called"\nFileClose $9\nFunctionEnd`).join('\n')
    const binary = join(area, 'office-gate-probe.exe')
    const probe = join(area, 'office-gate-probe.nsi')
    // Only the production gate is executed. Rollback writes isolated markers;
    // no product Install/Uninstall section, registry, profile, or startup is used.
    write(probe, `Unicode true\nName "Isolated production Office gate probe"\nRequestExecutionLevel user\nSilentInstall silent\nAutoCloseWindow true\nOutFile "${nsisString(binary)}"\n!define INCLUDE_LICENSED_UNIVER\nVar ProbePluginsDir\n${rollbackFunctions}\nSection\nStrCpy $INSTDIR "${nsisString(install)}"\nStrCpy $ProbePluginsDir "${nsisString(plugins)}"\n${workingDirectory}\n${observedGate}\nFileOpen $9 "$INSTDIR\\continued.txt" w\nFileWrite $9 "verified"\nFileClose $9\nSectionEnd\n`)
    const compile = run(compiler, ['/V2', probe], area, join(area, 'compiler.log'))
    assert.equal(compile.status, 0, `${compile.stdout}\n${compile.stderr}`)
    const result = run(binary, [], area, join(area, 'run.log'))
    assert.equal(result.status, item.exitCode, result.stderr)
    assert.equal(readFileSync(join(install, 'status.txt'), 'utf8'), item.status)
    assert.equal(existsSync(join(install, 'continued.txt')), item.exitCode === 0)
    for (const name of ['RollbackUniverVendor', 'RollbackAppAsar']) assert.equal(existsSync(join(install, `${name}.txt`)), item.exitCode !== 0)
    assert.equal(readFileSync(sentinel, 'utf8'), 'unrelated fixture state')
    assert.equal(existsSync(invocation), item.helper && item.node)
    if (item.helper && item.node) {
      const observed = JSON.parse(readFileSync(invocation))
      assert.equal(realpathSync(observed.cwd), realpathSync(runtime))
      assert.equal(realpathSync(observed.execPath), realpathSync(join(plugins, 'node.exe')))
      assert.deepEqual(observed.args, ['verify-product', 'product', '--required'])
    }
  })
})
