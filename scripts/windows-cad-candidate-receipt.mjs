import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { verifyCadNativeProduct } from './cad-native-candidate.mjs'

const kind = 'agent-pi-dsh-windows-cad-native-candidate-build'

function git(root, args) {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024 }).trim()
}

function entry(path) {
  const stat = lstatSync(path)
  assert.ok(stat.isFile() && !stat.isSymbolicLink(), `Candidate build input must be a regular file: ${path}`)
  const bytes = readFileSync(path)
  return { name: basename(path), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}

function sources(root) {
  const paths = ['package.json', 'DSH_PIN', 'apps/desktop', 'bundles/tender-host/src', 'bundles/tender-web/src', 'bundles/engineering-cad/src', 'packages/engineering-cad', 'scripts']
  return [...new Set(git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...paths]).split('\0').filter(Boolean))].sort().map(path => {
    if (!existsSync(join(root, path))) return { path, missing: true }
    const { name, ...file } = entry(join(root, path))
    return { path, ...file }
  })
}

function currentReceipt(options) {
  const root = resolve(options.root), product = resolve(options.nativeCadProduct)
  const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const desktop = JSON.parse(readFileSync(join(root, 'apps/desktop/package.json'), 'utf8'))
  assert.equal(metadata.version, '3.9.6', 'This local native CAD candidate is restricted to version 3.9.6')
  assert.equal(desktop.version, metadata.version, 'Candidate desktop and product versions differ')
  assert.equal(metadata.agentPiProduct?.edition, 'mainline')
  assert.equal(metadata.license, 'GPL-3.0-only', 'The local candidate retains the current product license')
  assert.ok(['Agent-Pi-DSH-3.9.6-x64.exe', 'Agent-Pi-DSH-3.9.6-cad-native-candidate-x64.exe'].includes(basename(options.installerPath)), 'Candidate installer has the wrong version or product identity')
  verifyCadNativeProduct(product, root)
  return {
    schemaVersion: 1,
    kind,
    localOnly: true,
    publicationEligible: false,
    appVersion: metadata.version,
    edition: 'mainline',
    license: metadata.license,
    sourceCommit: git(root, ['rev-parse', 'HEAD']),
    sourceTreeClean: !git(root, ['status', '--porcelain=v1', '--untracked-files=all']),
    sourceFiles: sources(root),
    dshPin: readFileSync(join(root, 'DSH_PIN'), 'utf8').trim(),
    installer: entry(resolve(options.installerPath)),
    installerPayload: entry(resolve(options.payloadPath)),
    cadRuntimeManifest: entry(join(product, 'bundles/tender-web/lib/cad-viewer/CAD-NATIVE-VIEWER-BUILD.json')),
    cadNativeBuildReceipt: entry(join(product, 'bundles/tender-host/lib/cad-native/CAD-NATIVE-BUILD.json')),
    dshBuildReceipt: entry(resolve(options.dshReceiptPath)),
  }
}

export function createWindowsCadCandidateReceipt(options) {
  const receipt = currentReceipt(options)
  writeFileSync(resolve(options.receiptPath), `${JSON.stringify(receipt, null, 2)}\n`)
  return receipt
}

export function verifyWindowsCadCandidateReceipt(options) {
  const receipt = JSON.parse(readFileSync(resolve(options.receiptPath), 'utf8'))
  assert.equal(receipt.kind, kind, 'This verifier accepts only a local native CAD candidate')
  assert.deepEqual(receipt, currentReceipt(options), 'Local native CAD candidate differs from its build receipt')
  return receipt
}

export function main(args = process.argv.slice(2)) {
  const [mode, ...rest] = args
  assert.ok(['create', 'verify'].includes(mode), 'Usage: windows-cad-candidate-receipt.mjs <create|verify> --root <repo> --installer <file> --payload <file> --cad-native-product <product> --dsh-receipt <file> --receipt <file>')
  const names = { '--root': 'root', '--installer': 'installerPath', '--payload': 'payloadPath', '--cad-native-product': 'nativeCadProduct', '--dsh-receipt': 'dshReceiptPath', '--receipt': 'receiptPath' }
  const options = {}
  for (let i = 0; i < rest.length; i += 2) {
    assert.ok(names[rest[i]] && rest[i + 1] && !rest[i + 1].startsWith('--') && !options[names[rest[i]]], 'Invalid local candidate receipt argument')
    options[names[rest[i]]] = resolve(rest[i + 1])
  }
  assert.equal(Object.keys(options).length, Object.keys(names).length, 'All local candidate receipt arguments are required')
  const receipt = mode === 'create' ? createWindowsCadCandidateReceipt(options) : verifyWindowsCadCandidateReceipt(options)
  process.stdout.write(`Windows ${receipt.appVersion} local CAD candidate receipt ${mode}d; publication is disabled\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main()
