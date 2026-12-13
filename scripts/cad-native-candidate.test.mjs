import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { projectNativeCadHostDependencies, stageCadNativeCandidate, verifyCadNativeCandidateSource, verifyCadNativeProduct, writeCadNativeCandidateReceipts } from './cad-native-candidate.mjs'
import { createWindowsCadCandidateReceipt, verifyWindowsCadCandidateReceipt } from './windows-cad-candidate-receipt.mjs'
import { verifyWindowsBuildReceipt } from './windows-build-receipt.mjs'
import { verifyProductDependencyClosure } from './verify-runtime-dependencies.mjs'
import { distributionPolicy } from './dsh-distribution-policy.mjs'

const windows = { skip: process.platform !== 'win32' && 'The candidate ships a Windows-only native executable' }

test('portable packaging rejects the Windows candidate flag before building or staging', () => {
  const result = spawnSync(process.execPath, [join(import.meta.dirname, 'pack-runtime-payload.mjs'), '--cad-native-candidate-source', 'unused'], { encoding: 'utf8', windowsHide: true, timeout: 30000 })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Windows-only native CAD local candidate cannot enter a portable runtime payload/)
})

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'agent-pi-cad-native-'))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }))
  const source = join(root, 'candidate'), native = join(source, 'cad-native'), viewer = join(source, 'cad-viewer'), product = join(root, 'stage/product')
  function write(path, value) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, value) }
  const cs = join(root, 'fixture.cs')
  write(cs, 'using System; using System.IO; class Program { static int Main() { Console.WriteLine(Path.GetFileNameWithoutExtension(Environment.GetCommandLineArgs()[0]) == "dotnet" ? "10.0.116" : "AgentPiCadNative 3.8.67"); return 0; } }')
  mkdirSync(native, { recursive: true })
  const compiled = spawnSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['/nologo', `/out:${join(native, 'AgentPiCadNative.exe')}`, cs], { encoding: 'utf8', windowsHide: true, timeout: 30000 })
  assert.equal(compiled.status, 0, `${compiled.stdout}\n${compiled.stderr}`)
  const dotnet = join(root, 'dotnet.exe')
  copyFileSync(join(native, 'AgentPiCadNative.exe'), dotnet)
  for (const file of ['AgentPiCadNative.dll', 'ACadSharp.dll', 'coreclr.dll', 'hostfxr.dll', 'hostpolicy.dll', 'System.Private.CoreLib.dll']) write(join(native, file), `Fixture ${file}`)
  write(join(native, 'AgentPiCadNative.runtimeconfig.json'), JSON.stringify({ runtimeOptions: { tfm: 'net10.0', includedFrameworks: [{ name: 'Microsoft.NETCore.App', version: '10.0.16' }] } }))
  write(join(native, 'AgentPiCadNative.deps.json'), JSON.stringify({ runtimeTarget: { name: '.NETCoreApp,Version=v10.0/win-x64' }, libraries: { 'ACadSharp/3.8.67': {} } }))
  for (const file of ['ACadSharp-LICENSE.txt', 'DOTNET-LICENSE.txt', 'DOTNET-THIRD-PARTY-NOTICES.txt']) write(join(native, file), 'MIT License fixture. Permission is hereby granted, free of charge, to any person obtaining a copy.')
  write(join(viewer, 'index.html'), '<script src="app.js"></script><link rel="stylesheet" href="app.css">')
  write(join(viewer, 'app.js'), 'console.log("native renderer")')
  write(join(viewer, 'app.css'), 'body { color: black }')
  write(join(root, 'tools/cad-native-viewer/index.html'), 'Renderer source fixture')
  write(join(root, 'tools/cad-native-inspect/CadNativeInspect.csproj'), '<Project><AssemblyName>AgentPiCadNative</AssemblyName><TargetFramework>net10.0</TargetFramework><PackageReference Include="ACadSharp" Version="[3.8.67]" /></Project>')
  write(join(root, 'tools/cad-native-inspect/Program.cs'), 'Native decoder source fixture')
  write(join(root, 'tools/cad-native-inspect/packages.lock.json'), JSON.stringify({ dependencies: { 'net10.0': { ACadSharp: { resolved: '3.8.67', contentHash: 'hL3lsR42QTV37+pVobmg0QZM5c4g9iGPK6r2qgSh86KADyyXnZku/CPsPi53lxVp4kxWfuoVt8k+w1AY8CsHMQ==' } } } }))
  write(join(product, 'package.json'), JSON.stringify({ agentPiProduct: { edition: 'mainline' } }))
  const hostPackage = { name: 'host-fixture', dependencies: { '@mlightcad/data-model': '1.14.3', '@mlightcad/libredwg-converter': '3.14.3', '@mlightcad/libredwg-web': '0.7.10' } }
  const hostLock = { lockfileVersion: 3, packages: { '': { dependencies: hostPackage.dependencies }, ...Object.fromEntries(Object.entries(hostPackage.dependencies).map(([name, version]) => [`node_modules/${name}`, { version }])) } }
  for (const [file, value] of [['package.json', hostPackage], ['package-lock.json', hostLock]]) {
    write(join(root, 'bundles/tender-host', file), JSON.stringify(value))
    write(join(product, 'bundles/tender-host', file), JSON.stringify(value))
  }
  writeCadNativeCandidateReceipts(root, source, dotnet)
  return { root, source, native, viewer, product, dotnet, write }
}

test('native staging projects only the two retired dependencies and passes the unchanged product dependency closure', t => {
  const root = mkdtempSync(join(tmpdir(), 'agent-pi-cad-dependency-projection-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const product = join(root, 'stage/product'), dsh = join(root, 'stage/deepseek-harness')
  const write = (path, value) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value)) }
  write(join(product, 'package.json'), { version: '3.9.6', agentPiProduct: { edition: 'mainline' } })
  for (const path of ['apps/cli', ...distributionPolicy.requiredWorkspaces]) write(join(dsh, path, 'package.json'), { name: path })
  write(join(product, 'packages/business-core/package.json'), { name: 'business-core' })
  const dependencies = { '@mlightcad/data-model': '1.14.3', 'pdf-lib': '1.17.1', '@mlightcad/libredwg-converter': '3.14.3', '@mlightcad/libredwg-web': '0.7.10' }
  const manifest = { name: 'dsh-tender-host', dependencies, exports: { '.': './src/index.ts' } }
  const lock = { lockfileVersion: 3, packages: { '': { dependencies }, ...Object.fromEntries(Object.entries(dependencies).map(([name, version]) => [`node_modules/${name}`, { version, integrity: `unchanged-${name}` }])) } }
  for (const [file, value] of [['package.json', manifest], ['package-lock.json', lock]]) {
    write(join(root, 'bundles/tender-host', file), value)
    write(join(product, 'bundles/tender-host', file), value)
  }
  const sourceBytes = ['package.json', 'package-lock.json'].map(file => readFileSync(join(root, 'bundles/tender-host', file)))
  const host = join(product, 'bundles/tender-host')
  for (const name of ['@mlightcad/data-model', 'pdf-lib']) write(join(host, 'node_modules', name, 'package.json'), { name })
  write(join(host, 'node_modules/.package-lock.json'), { lockfileVersion: 3, packages: lock.packages })
  assert.throws(() => verifyProductDependencyClosure(dsh, product), /libredwg-converter|libredwg-web/)
  projectNativeCadHostDependencies(root, product)
  const projected = JSON.parse(readFileSync(join(host, 'package.json')))
  assert.deepEqual(projected.dependencies, { '@mlightcad/data-model': '1.14.3', 'pdf-lib': '1.17.1' })
  for (const path of ['package-lock.json', 'node_modules/.package-lock.json']) {
    const actual = JSON.parse(readFileSync(join(host, path)))
    assert.deepEqual(actual.packages['node_modules/pdf-lib'], lock.packages['node_modules/pdf-lib'])
    assert.equal(actual.packages['node_modules/@mlightcad/libredwg-converter'], undefined)
    assert.equal(actual.packages['node_modules/@mlightcad/libredwg-web'], undefined)
  }
  assert.ok(verifyProductDependencyClosure(dsh, product).packages > 2)
  assert.doesNotThrow(() => projectNativeCadHostDependencies(root, product), 'projection must be idempotent')
  for (const [index, file] of ['package.json', 'package-lock.json'].entries()) assert.deepEqual(readFileSync(join(root, 'bundles/tender-host', file)), sourceBytes[index])
  write(join(host, 'node_modules/@mlightcad/data-model/package.json'), { name: '@mlightcad/data-model', dependencies: { 'missing-kept-dependency': '1' } })
  assert.throws(() => verifyProductDependencyClosure(dsh, product), /missing-kept-dependency/)
})

test('candidate receipts are deterministic and bind sources, every native artifact, and renderer assets', windows, t => {
  const f = fixture(t)
  const before = readFileSync(join(f.native, 'CAD-NATIVE-BUILD.json'))
  writeCadNativeCandidateReceipts(f.root, f.source, f.dotnet)
  assert.deepEqual(readFileSync(join(f.native, 'CAD-NATIVE-BUILD.json')), before)
  assert.equal(verifyCadNativeCandidateSource(f.root, f.source).runtimeVersion, '10.0.16')
  for (const file of [join(f.native, 'ACadSharp.dll'), join(f.viewer, 'app.js'), join(f.root, 'tools/cad-native-inspect/Program.cs')]) {
    const original = readFileSync(file)
    writeFileSync(file, Buffer.concat([original, Buffer.from('x')]))
    assert.throws(() => verifyCadNativeCandidateSource(f.root, f.source), /differs/)
    writeFileSync(file, original)
  }
  f.write(join(f.native, 'bin/unreceipted.dll'), 'An extra runtime file must never be omitted by source directory filters')
  assert.throws(() => verifyCadNativeCandidateSource(f.root, f.source), /differs/)
})

test('staging removes only incumbent CAD runtimes and rejects LibreDWG leftovers or a changed staged binary', windows, t => {
  const f = fixture(t)
  for (const file of ['bundles/tender-host/lib/cad-decoder/libredwg-web.wasm', 'bundles/tender-host/node_modules/@mlightcad/libredwg-web/index.js', 'bundles/tender-host/node_modules/@mlightcad/libredwg-converter/index.js', 'bundles/tender-web/lib/cad-viewer/workers/libredwg-web.wasm']) f.write(join(f.product, file), 'Old decoder fixture')
  const preserved = ['knowledge/customer-template.docx', 'bundles/project-plan/runtime/required.jar', 'original-project/drawing.dwg']
  for (const file of preserved) f.write(join(f.product, file), `Preserve ${file}`)
  const peer = join(f.root, 'external-original/keep.txt')
  f.write(peer, 'External peer data')
  symlinkSync(dirname(peer), join(f.product, 'bundles/tender-host/lib/cad-decoder/peer'), 'junction')
  assert.equal(stageCadNativeCandidate(f.root, f.source, f.product).engine, 'ACadSharp')
  assert.equal(existsSync(join(f.product, 'bundles/tender-host/lib/cad-decoder')), false)
  assert.equal(readFileSync(peer, 'utf8'), 'External peer data')
  for (const file of preserved) assert.equal(readFileSync(join(f.product, file), 'utf8'), `Preserve ${file}`)
  const extra = join(f.product, 'bundles/tender-host/node_modules/nested/libredwg-web.wasm')
  f.write(extra, 'Unapproved old decoder')
  assert.throws(() => verifyCadNativeProduct(f.product, f.root), /LibreDWG runtime remains/)
  rmSync(extra)
  const sibling = join(dirname(f.product), 'deepseek-harness')
  f.write(join(sibling, 'package.json'), '{}')
  f.write(join(sibling, 'node_modules/libredwg-web/decoder.wasm'), 'A sibling runtime must not hide the retired decoder')
  assert.throws(() => verifyCadNativeProduct(f.product, f.root), /LibreDWG runtime remains/)
  rmSync(join(sibling, 'node_modules/libredwg-web'), { recursive: true })
  f.write(join(f.product, 'bundles/tender-host/lib/cad-native/coreclr.dll'), 'Modified runtime')
  assert.throws(() => verifyCadNativeProduct(f.product, f.root), /differs/)
})

test('candidate requires the pinned self-contained runtime and actual SDK and CLI version execution', windows, t => {
  const f = fixture(t)
  const config = join(f.native, 'AgentPiCadNative.runtimeconfig.json')
  const before = readFileSync(config)
  f.write(config, JSON.stringify({ runtimeOptions: { tfm: 'net10.0', framework: { name: 'Microsoft.NETCore.App', version: '10.0.16' } } }))
  assert.throws(() => writeCadNativeCandidateReceipts(f.root, f.source, f.dotnet), /self-contained/)
  writeFileSync(config, before)
  assert.throws(() => writeCadNativeCandidateReceipts(f.root, f.source, process.execPath), /version differs/)
  copyFileSync(process.execPath, join(f.native, 'AgentPiCadNative.exe'))
  assert.throws(() => writeCadNativeCandidateReceipts(f.root, f.source, f.dotnet), /version differs/)
})

test('linked input or destination and Tender staging fail before deleting a managed tree', windows, t => {
  const f = fixture(t)
  const original = join(f.root, 'original/keep.txt')
  f.write(original, 'Original data')
  const managed = join(f.product, 'bundles/tender-host/lib/cad-decoder')
  mkdirSync(dirname(managed), { recursive: true })
  symlinkSync(dirname(original), managed, 'junction')
  assert.throws(() => stageCadNativeCandidate(f.root, f.source, f.product), /Linked/)
  assert.equal(readFileSync(original, 'utf8'), 'Original data')
  rmSync(managed)
  f.write(join(f.product, 'package.json'), JSON.stringify({ agentPiProduct: { edition: 'tender' } }))
  assert.throws(() => stageCadNativeCandidate(f.root, f.source, f.product), /mainline/)
  symlinkSync(dirname(original), join(f.viewer, 'linked-assets'), 'junction')
  assert.throws(() => verifyCadNativeCandidateSource(f.root, f.source), /Linked CAD input/)
  assert.equal(readFileSync(original, 'utf8'), 'Original data')
})

test('a dirty untagged local candidate binds actual source and payload bytes and is rejected by the publication verifier', windows, t => {
  const f = fixture(t)
  stageCadNativeCandidate(f.root, f.source, f.product)
  f.write(join(f.root, 'package.json'), JSON.stringify({ version: '3.9.6', license: 'GPL-3.0-only', agentPiProduct: { edition: 'mainline' } }))
  f.write(join(f.root, 'apps/desktop/package.json'), JSON.stringify({ version: '3.9.6' }))
  f.write(join(f.root, 'DSH_PIN'), 'fixture-dsh-pin\n')
  f.write(join(f.root, '.gitignore'), 'candidate/\nstage/\ndotnet.exe\nfixture.cs\nrelease/\nDSH-BUILD-RECEIPT.json\n')
  const git = args => {
    const run = spawnSync('git', ['-C', f.root, ...args], { encoding: 'utf8', windowsHide: true, timeout: 30000 })
    assert.equal(run.status, 0, run.stderr)
    return run.stdout.trim()
  }
  git(['init'])
  git(['config', 'user.name', 'Isolated candidate fixture'])
  git(['config', 'user.email', 'candidate-fixture@example.invalid'])
  git(['add', '.'])
  git(['commit', '-m', 'Isolated candidate source fixture'])
  const localModule = join(f.root, 'apps/desktop/local-only.mjs')
  f.write(localModule, 'export const localCandidate = true\n')
  const options = {
    root: f.root, nativeCadProduct: f.product,
    installerPath: join(f.root, 'release/Agent-Pi-DSH-3.9.6-cad-native-candidate-x64.exe'),
    payloadPath: join(f.root, 'release/payload.7z'),
    dshReceiptPath: join(f.root, 'DSH-BUILD-RECEIPT.json'),
    receiptPath: join(f.root, 'release/local.candidate.json'),
  }
  for (const file of [options.installerPath, options.payloadPath, options.dshReceiptPath]) f.write(file, `Fixture ${file}`)
  const receipt = createWindowsCadCandidateReceipt(options)
  assert.equal(receipt.sourceTreeClean, false)
  assert.equal(receipt.sourceCommit, git(['rev-parse', 'HEAD']))
  assert.equal(receipt.publicationEligible, false)
  assert.equal(receipt.localOnly, true)
  assert.doesNotThrow(() => verifyWindowsCadCandidateReceipt(options))
  assert.throws(() => verifyWindowsBuildReceipt(options), /unsupported Windows build receipt/)
  f.write(localModule, 'Changed source after candidate packaging')
  assert.throws(() => verifyWindowsCadCandidateReceipt(options), /differs/)
  f.write(localModule, 'export const localCandidate = true\n')
  assert.doesNotThrow(() => verifyWindowsCadCandidateReceipt(options))
  f.write(options.payloadPath, 'Changed payload after packaging')
  assert.throws(() => verifyWindowsCadCandidateReceipt(options), /differs/)
})
