import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const moduleRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const nativePath = 'bundles/tender-host/lib/cad-native'
const viewerPath = 'bundles/tender-web/lib/cad-viewer'
const nativeReceipt = 'CAD-NATIVE-BUILD.json'
const viewerReceipt = 'CAD-NATIVE-VIEWER-BUILD.json'
const pins = { engine: 'ACadSharp', version: '3.8.67', sdkVersion: '10.0.116', runtimeVersion: '10.0.16', rid: 'win-x64', selfContained: true }
const sourcePaths = ['tools/cad-native-inspect/CadNativeInspect.csproj', 'tools/cad-native-inspect/Program.cs', 'tools/cad-native-inspect/packages.lock.json']
const excludedHostDependencies = ['@mlightcad/libredwg-converter', '@mlightcad/libredwg-web']
const nativeRequired = ['AgentPiCadNative.exe', 'AgentPiCadNative.dll', 'AgentPiCadNative.deps.json', 'AgentPiCadNative.runtimeconfig.json', 'ACadSharp.dll', 'coreclr.dll', 'hostfxr.dll', 'hostpolicy.dll', 'System.Private.CoreLib.dll', 'ACadSharp-LICENSE.txt', 'DOTNET-LICENSE.txt', 'DOTNET-THIRD-PARTY-NOTICES.txt']

function ordinaryAncestors(path) {
  for (let current = resolve(path); ; current = dirname(current)) {
    const entry = lstatSync(current, { throwIfNoEntry: false })
    assert.ok(!entry || (entry.isDirectory() && !entry.isSymbolicLink()), `Linked or non-directory CAD path: ${current}`)
    if (current === dirname(current)) break
  }
}

function inventory(directory, excluded = '', sources = false) {
  ordinaryAncestors(directory)
  assert.ok(lstatSync(directory, { throwIfNoEntry: false })?.isDirectory(), `CAD directory missing: ${directory}`)
  const files = []
  function walk(current) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (sources && ['.git', 'node_modules', 'bin', 'obj'].includes(entry.name)) continue
      const path = join(current, entry.name)
      assert.ok(!entry.isSymbolicLink(), `Linked CAD input: ${path}`)
      if (entry.isDirectory()) walk(path)
      else {
        assert.ok(entry.isFile(), `Non-regular CAD input: ${path}`)
        const name = relative(directory, path).split(sep).join('/')
        if (name === excluded) continue
        assert.ok(!/libredwg/i.test(name), `LibreDWG is forbidden in the native candidate: ${name}`)
        const bytes = readFileSync(path)
        files.push({ path: name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
      }
    }
  }
  walk(directory)
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
}

function fileRecord(root, path) {
  ordinaryAncestors(dirname(join(root, path)))
  assert.ok(lstatSync(join(root, path), { throwIfNoEntry: false })?.isFile(), `CAD source missing: ${path}`)
  assert.ok(!lstatSync(join(root, path)).isSymbolicLink(), `Linked CAD source: ${path}`)
  const bytes = readFileSync(join(root, path))
  return { path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}

function nativeSources(root) {
  return inventory(join(root, 'tools/cad-native-inspect'), '', true).map(file => ({ ...file, path: `tools/cad-native-inspect/${file.path}` }))
}

function smoke(command, expected) {
  const run = spawnSync(command, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 15000, maxBuffer: 65536 })
  if (run.error) throw run.error
  assert.equal(run.status, 0, `CAD version check failed: ${(run.stderr || '').slice(0, 1000)}`)
  assert.equal(run.stdout.trim(), expected, 'CAD tool version differs from its pin')
}

function verifyNativeFiles(directory) {
  for (const name of nativeRequired) assert.ok(lstatSync(join(directory, name), { throwIfNoEntry: false })?.isFile(), `Native CAD runtime missing: ${name}`)
  const config = JSON.parse(readFileSync(join(directory, 'AgentPiCadNative.runtimeconfig.json'), 'utf8')).runtimeOptions
  assert.equal(config.tfm, 'net10.0')
  assert.deepEqual(config.includedFrameworks, [{ name: 'Microsoft.NETCore.App', version: pins.runtimeVersion }], 'Native CAD must include the pinned self-contained .NET runtime')
  assert.ok(!config.framework && !config.frameworks, 'Native CAD must not depend on a machine-wide .NET installation')
  const deps = JSON.parse(readFileSync(join(directory, 'AgentPiCadNative.deps.json'), 'utf8'))
  assert.ok(deps.libraries?.[`ACadSharp/${pins.version}`], 'Native CAD dependency pin differs')
  assert.match(deps.runtimeTarget?.name || '', /\/win-x64$/)
  for (const name of ['ACadSharp-LICENSE.txt', 'DOTNET-LICENSE.txt', 'DOTNET-THIRD-PARTY-NOTICES.txt']) {
    assert.ok(readFileSync(join(directory, name), 'utf8').trim().length > 40, `Native CAD notice is empty: ${name}`)
  }
  for (const name of ['ACadSharp-LICENSE.txt', 'DOTNET-LICENSE.txt']) assert.match(readFileSync(join(directory, name), 'utf8'), /Permission is hereby granted/)
}

function verifyViewerFiles(files) {
  assert.ok(files.some(file => file.path === 'index.html'), 'Native CAD renderer missing index.html')
  assert.ok(files.some(file => file.path.endsWith('.js')), 'Native CAD renderer missing emitted JavaScript')
  assert.ok(files.some(file => file.path.endsWith('.css')), 'Native CAD renderer missing emitted CSS')
  assert.ok(!files.some(file => file.path.endsWith('.wasm')), 'The native CAD renderer must not contain a WASM decoder')
}

function verifyPair(native, viewer, root) {
  const receipt = JSON.parse(readFileSync(join(native, nativeReceipt), 'utf8'))
  assert.equal(receipt.schema, 'agent-pi-dsh/cad-native-build/v1')
  for (const [key, value] of Object.entries(pins)) assert.equal(receipt[key], value, `Native CAD ${key} pin differs`)
  verifyNativeFiles(native)
  assert.deepEqual(inventory(native, nativeReceipt), receipt.files, 'Native CAD runtime differs from its build receipt')
  if (root) assert.deepEqual(nativeSources(root), receipt.sources, 'Native CAD build source differs')
  const renderer = JSON.parse(readFileSync(join(viewer, viewerReceipt), 'utf8'))
  assert.equal(renderer.schema, 'agent-pi-dsh/cad-native-viewer-build/v1')
  const files = inventory(viewer, viewerReceipt)
  verifyViewerFiles(files)
  assert.deepEqual(files, renderer.files, 'Native CAD renderer differs from its build receipt')
  if (root) assert.deepEqual(inventory(join(root, 'tools/cad-native-viewer'), '', true), renderer.sources, 'Native CAD renderer source differs')
  smoke(join(native, 'AgentPiCadNative.exe'), `AgentPiCadNative ${pins.version}`)
  return { ...pins, nativeFiles: receipt.files.length, viewerFiles: files.length }
}

export function writeCadNativeCandidateReceipts(root, source, dotnet) {
  assert.equal(process.platform, 'win32', 'This CAD candidate is Windows-only')
  smoke(dotnet, pins.sdkVersion)
  const native = join(source, 'cad-native'), viewer = join(source, 'cad-viewer')
  verifyNativeFiles(native)
  const files = inventory(viewer, viewerReceipt)
  verifyViewerFiles(files)
  const lock = JSON.parse(readFileSync(join(root, sourcePaths[2]), 'utf8'))
  assert.equal(lock.dependencies?.['net10.0']?.ACadSharp?.resolved, pins.version)
  assert.equal(lock.dependencies['net10.0'].ACadSharp.contentHash, 'hL3lsR42QTV37+pVobmg0QZM5c4g9iGPK6r2qgSh86KADyyXnZku/CPsPi53lxVp4kxWfuoVt8k+w1AY8CsHMQ==')
  const csproj = readFileSync(join(root, sourcePaths[0]), 'utf8')
  assert.match(csproj, /<AssemblyName>AgentPiCadNative<\/AssemblyName>/)
  assert.match(csproj, /<TargetFramework>net10\.0<\/TargetFramework>/)
  assert.ok(csproj.includes(`Include="ACadSharp" Version="[${pins.version}]"`))
  for (const path of sourcePaths) fileRecord(root, path)
  writeFileSync(join(native, nativeReceipt), `${JSON.stringify({ schema: 'agent-pi-dsh/cad-native-build/v1', ...pins, sources: nativeSources(root), files: inventory(native, nativeReceipt) }, null, 2)}\n`)
  writeFileSync(join(viewer, viewerReceipt), `${JSON.stringify({ schema: 'agent-pi-dsh/cad-native-viewer-build/v1', sources: inventory(join(root, 'tools/cad-native-viewer'), '', true), files }, null, 2)}\n`)
  return verifyPair(native, viewer, root)
}

export function verifyCadNativeCandidateSource(root, source) {
  assert.equal(process.platform, 'win32', 'This CAD candidate is Windows-only')
  return verifyPair(join(source, 'cad-native'), join(source, 'cad-viewer'), root)
}

export function assertNoLibreDwgRuntime(product) {
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      assert.ok(!/libredwg/i.test(entry.name), `LibreDWG runtime remains in the candidate: ${path}`)
      if (entry.isDirectory() && !entry.isSymbolicLink()) walk(path)
    }
  }
  assert.ok(!existsSync(join(product, 'bundles/tender-host/lib/cad-decoder')), 'The retired CAD host decoder remains in the candidate')
  walk(product)
}

function stagedProduct(root, product) {
  const child = relative(resolve(root), resolve(product))
  assert.ok(child && !isAbsolute(child) && child !== '..' && !child.startsWith(`..${sep}`), 'Native CAD staging must be inside the repository, outside its source root')
  assert.equal(JSON.parse(readFileSync(join(product, 'package.json'), 'utf8')).agentPiProduct?.edition, 'mainline', 'Native CAD acceptance is restricted to the mainline product')
}

export function projectNativeCadHostDependencies(root, product) {
  stagedProduct(root, product)
  const host = 'bundles/tender-host'
  for (const file of ['package.json', 'package-lock.json']) {
    fileRecord(root, `${host}/${file}`)
    fileRecord(product, `${host}/${file}`)
  }
  const original = JSON.parse(readFileSync(join(root, host, 'package.json'), 'utf8'))
  const originalLock = JSON.parse(readFileSync(join(root, host, 'package-lock.json'), 'utf8'))
  assert.equal(originalLock.lockfileVersion, 3, 'Native CAD dependency projection requires the reviewed npm lock format')
  assert.deepEqual(originalLock.packages?.['']?.dependencies, original.dependencies, 'Source host manifest and frozen lock differ')
  const projected = structuredClone(original), lock = structuredClone(originalLock)
  for (const name of excludedHostDependencies) {
    assert.ok(original.dependencies?.[name] && originalLock.packages[`node_modules/${name}`], `Source host dependency is missing: ${name}`)
    delete projected.dependencies[name]
    delete lock.packages[''].dependencies[name]
    delete lock.packages[`node_modules/${name}`]
  }
  for (const [file, source, expected] of [['package.json', original, projected], ['package-lock.json', originalLock, lock]]) {
    const current = JSON.parse(readFileSync(join(product, host, file), 'utf8'))
    try { assert.deepEqual(current, source) } catch { assert.deepEqual(current, expected, `Unexpected staged host changes before native projection: ${file}`) }
  }
  const hidden = join(product, host, 'node_modules/.package-lock.json')
  let hiddenLock
  if (existsSync(hidden)) {
    fileRecord(product, `${host}/node_modules/.package-lock.json`)
    hiddenLock = JSON.parse(readFileSync(hidden, 'utf8'))
    assert.equal(hiddenLock.lockfileVersion, 3)
    for (const name of excludedHostDependencies) {
      delete hiddenLock.packages?.['']?.dependencies?.[name]
      delete hiddenLock.packages?.[`node_modules/${name}`]
    }
  }
  writeFileSync(join(product, host, 'package.json'), `${JSON.stringify(projected, null, 2)}\n`)
  writeFileSync(join(product, host, 'package-lock.json'), `${JSON.stringify(lock, null, 2)}\n`)
  if (hiddenLock) writeFileSync(hidden, `${JSON.stringify(hiddenLock, null, 2)}\n`)
}

export function verifyCadNativeProduct(product, root) {
  assert.equal(process.platform, 'win32', 'This CAD candidate is Windows-only')
  assert.equal(JSON.parse(readFileSync(join(product, 'package.json'), 'utf8')).agentPiProduct?.edition, 'mainline', 'Native CAD acceptance is restricted to the mainline product')
  const result = verifyPair(join(product, nativePath), join(product, viewerPath), root)
  const host = join(product, 'bundles/tender-host')
  const manifest = JSON.parse(readFileSync(join(host, 'package.json'), 'utf8'))
  const lock = JSON.parse(readFileSync(join(host, 'package-lock.json'), 'utf8'))
  assert.deepEqual(lock.packages?.['']?.dependencies, manifest.dependencies, 'Native host manifest and lock differ')
  for (const name of excludedHostDependencies) assert.ok(!(name in (manifest.dependencies || {})) && !lock.packages?.[`node_modules/${name}`], `Native host still declares the retired dependency: ${name}`)
  assertNoLibreDwgRuntime(product)
  if (existsSync(join(dirname(product), 'deepseek-harness/package.json'))) assertNoLibreDwgRuntime(dirname(product))
  return result
}

export function stageCadNativeCandidate(root, source, product) {
  verifyCadNativeCandidateSource(root, source)
  stagedProduct(root, product)
  const replaced = [nativePath, viewerPath, 'bundles/tender-host/lib/cad-decoder', 'bundles/tender-host/node_modules/@mlightcad/libredwg-web', 'bundles/tender-host/node_modules/@mlightcad/libredwg-converter']
  for (const path of replaced) {
    const destination = resolve(product, path)
    ordinaryAncestors(destination)
    for (const input of ['cad-native', 'cad-viewer']) {
      const overlap = relative(destination, resolve(source, input))
      assert.ok(isAbsolute(overlap) || overlap === '..' || overlap.startsWith(`..${sep}`), 'Native CAD input overlaps a replaced staging directory')
      const nested = relative(resolve(source, input), destination)
      assert.ok(isAbsolute(nested) || nested === '..' || nested.startsWith(`..${sep}`), 'Native CAD staging overlaps its input directory')
    }
  }
  for (const path of replaced) rmSync(join(product, path), { recursive: true, force: true })
  for (const [input, output] of [['cad-native', nativePath], ['cad-viewer', viewerPath]]) {
    mkdirSync(dirname(join(product, output)), { recursive: true })
    cpSync(join(source, input), join(product, output), { recursive: true })
  }
  projectNativeCadHostDependencies(root, product)
  return verifyCadNativeProduct(product, root)
}

export function main(args = process.argv.slice(2)) {
  const [mode, ...rest] = args
  assert.ok(['receipt', 'verify-source', 'stage', 'verify'].includes(mode), 'Usage: cad-native-candidate.mjs <receipt|verify-source|stage|verify> --root <repo> --source <candidate> --product <staged-product> --dotnet <sdk-dotnet>')
  const options = {}
  for (let i = 0; i < rest.length; i += 2) {
    assert.ok(['--root', '--source', '--product', '--dotnet'].includes(rest[i]) && rest[i + 1] && !rest[i + 1].startsWith('--') && !options[rest[i]], 'Invalid native CAD candidate argument')
    options[rest[i]] = resolve(rest[i + 1])
  }
  const root = options['--root'] || moduleRoot
  if (['receipt', 'verify-source', 'stage'].includes(mode)) assert.ok(options['--source'], '--source is required')
  if (['stage', 'verify'].includes(mode)) assert.ok(options['--product'], '--product is required')
  if (mode === 'receipt') assert.ok(options['--dotnet'], '--dotnet is required to verify the pinned SDK')
  const result = mode === 'receipt' ? writeCadNativeCandidateReceipts(root, options['--source'], options['--dotnet'])
    : mode === 'verify-source' ? verifyCadNativeCandidateSource(root, options['--source'])
      : mode === 'stage' ? stageCadNativeCandidate(root, options['--source'], options['--product'])
        : verifyCadNativeProduct(options['--product'], options['--root'])
  process.stdout.write(`${JSON.stringify(result)}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main()
