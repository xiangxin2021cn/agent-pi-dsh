#!/usr/bin/env node

import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expectedDshCommit, expectedDshVersion } from './verify-dsh-runtime.mjs'

export const dshBuildReceiptName = 'DSH-BUILD-RECEIPT.json'
export const dshBuildReceiptSchema = 1
export const dshBuildCommands = ['node node_modules/tsx/dist/cli.mjs scripts/.agent-pi-clean-rc2.ts', 'pnpm run build']

export function adaptRc2Cleaner(source) {
  const before = ': typesDirectory === nativeEntryOutput'
  if (source.split(before).length !== 2) throw new Error('rc.2 cleaner layout changed; review the build adapter')
  return source.replace(before, ": typesDirectory === nativeEntryOutput || typesDirectory === join(this.root, 'lib/desktop-keyboard-test-types')")
}
export const dshRuntimeFilePolicy = Object.freeze(JSON.parse(readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'dsh-runtime-file-policy.json'),
  'utf8',
)))

const excludedDirectoryNames = new Set(dshRuntimeFilePolicy.excludedDirectoryNames)
const excludedRootDirectoryNames = new Set(dshRuntimeFilePolicy.excludedRootDirectoryNames)
const excludedFileNames = new Set(dshRuntimeFilePolicy.excludedFileNames)
const excludedFileSuffixes = dshRuntimeFilePolicy.excludedFileSuffixes

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    stdio: options.stdio ?? 'pipe',
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim()
    throw new Error(`${command} ${args.join(' ')} failed (${result.status})${detail ? `: ${detail}` : ''}`)
  }
  return (result.stdout || '').trim()
}

function git(dsh, args) {
  return run('git', ['-C', dsh, ...args])
}

function normalizePath(root, file) {
  return relative(root, file).split(sep).join('/')
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function describeFile(root, path) {
  const absolute = join(root, path)
  if (!existsSync(absolute) || !statSync(absolute).isFile()) {
    throw new Error(`DSH build input missing regular file: ${path}`)
  }
  return { path, bytes: statSync(absolute).size, sha256: sha256(absolute) }
}

function isArtifact(relativePath) {
  if (relativePath.endsWith('.map') || relativePath.endsWith('.tsbuildinfo')) return false
  if (relativePath.startsWith('apps/web/dist/')) return true
  if (relativePath.startsWith('packages/experimental/cua-animations/native/bin/')) return true
  // Official alpha.4 builds replace this published CLI documentation tree.
  if (relativePath.startsWith('apps/cli/docs/')) return true
  if (relativePath.startsWith('lib/desktop-keyboard-test-types/')) return true
  const parts = relativePath.split('/')
  return parts.includes('lib') && ['apps', 'packages', 'vendor', 'native'].includes(parts[0])
}

function isExcludedFile(relativePath) {
  const normalized = relativePath.split(sep).join('/')
  const parts = normalized.split('/')
  const name = parts.at(-1)
  return parts.slice(0, -1).some((part) => excludedDirectoryNames.has(part))
    || (parts.length > 1 && excludedRootDirectoryNames.has(parts[0]))
    // Built per platform after extracting the portable receipt. The native
    // runtime gate exercises the actual flock binary with the packaged Node.
    || dshRuntimeFilePolicy.platformBuiltFiles.includes(normalized)
    || excludedFileNames.has(name)
    || excludedFileSuffixes.some((suffix) => name.endsWith(suffix))
}

function walkFiles(root, directory = root, output = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolute = join(directory, entry.name)
    const rel = normalizePath(root, absolute)
    const excludedDirectory = excludedDirectoryNames.has(entry.name)
      || (directory === root && excludedRootDirectoryNames.has(entry.name))
    if (entry.isDirectory() && excludedDirectory) continue
    if (entry.isSymbolicLink()) {
      if (excludedDirectory || isExcludedFile(rel)) continue
      throw new Error(`DSH packaged runtime must not be a symlink: ${rel}`)
    }
    if (entry.isDirectory()) walkFiles(root, absolute, output)
    else if (entry.isFile()) {
      if (!isExcludedFile(rel)) output.push(rel)
    }
  }
  return output
}

function runtimeInventory(dsh, expectedPaths) {
  // Old overlay installs may keep files that are no longer part of this build.
  // Apply the scope before validating locale metadata or opening files.
  const paths = walkFiles(dsh).filter(path => !expectedPaths || expectedPaths.has(path)).sort()
  assertPluginDetailFiles(dsh, paths)
  for (const marker of ['apps/cli/lib/bin.js', 'apps/web/dist/index.html']) {
    if (!paths.includes(marker)) throw new Error(`official DSH build did not produce ${marker}`)
  }
  return {
    sourceFiles: paths.filter((path) => !isArtifact(path)).map((path) => describeFile(dsh, path)),
    artifacts: paths.filter((path) => isArtifact(path)).map((path) => describeFile(dsh, path)),
  }
}

function assertPluginDetailFiles(dsh, paths) {
  const present = new Set(paths)
  for (const path of paths) {
    const locale = /^(.*)\/locale\/[^/]+\.json$/.exec(path)
    if (!locale || !present.has(`${locale[1]}/package.json`)) continue
    let detail
    try {
      detail = JSON.parse(readFileSync(join(dsh, path), 'utf8'))?.meta?.detail
    } catch (cause) {
      throw new Error(`Could not read plugin locale metadata: ${path}`, { cause })
    }
    if (detail === undefined) continue
    if (typeof detail !== 'string' || !/\.(?:md|markdown)$/i.test(detail)
      || detail.includes('\\') || /^[A-Za-z][A-Za-z\d+.-]*:/.test(detail)
      || detail.split('/').some((part) => ['', '.', '..'].includes(part))) {
      throw new Error(`Invalid plugin detail path in ${path}`)
    }
    if (!present.has(`${locale[1]}/${detail}`)) {
      throw new Error(`Plugin detail file missing: ${locale[1]}/${detail} (declared in ${path})`)
    }
  }
}

function trackedSourceInventory(dsh) {
  const paths = git(dsh, ['ls-files', '-z'])
    .split('\0')
    .filter(Boolean)
    .map((path) => path.split('\\').join('/'))
    .filter((path) => !isExcludedFile(path) && !isArtifact(path))
    .sort()
  return paths.map((path) => describeFile(dsh, path))
}

export function assertExactCleanDsh(dshRoot, productRoot) {
  const dsh = realpathSync(resolve(dshRoot))
  const product = resolve(productRoot)
  const top = resolve(git(dsh, ['rev-parse', '--show-toplevel']))
  if (top.toLowerCase() !== dsh.toLowerCase()) {
    throw new Error(`DSH path is not its Git worktree root: ${dsh}`)
  }
  const commit = git(dsh, ['rev-parse', 'HEAD'])
  if (commit !== expectedDshCommit) {
    throw new Error(`DSH source commit is ${commit}; expected ${expectedDshCommit}`)
  }
  const dirty = git(dsh, ['status', '--porcelain=v1', '--untracked-files=all'])
  if (dirty) throw new Error(`DSH source checkout is not clean:\n${dirty}`)
  const version = JSON.parse(readFileSync(join(dsh, 'package.json'), 'utf8')).version
  if (version !== expectedDshVersion) {
    throw new Error(`DSH source version is ${version}; expected ${expectedDshVersion}`)
  }
  const pin = readFileSync(join(product, 'DSH_PIN'), 'utf8').trim()
  if (pin !== expectedDshCommit) {
    throw new Error(`DSH_PIN is ${pin}; expected ${expectedDshCommit}`)
  }
  return { dsh, product, commit, version, pin }
}

export function writeDshBuildReceipt({ dshRoot, productRoot, receiptPath }) {
  const identity = assertExactCleanDsh(dshRoot, productRoot)
  const inventory = runtimeInventory(identity.dsh)
  assertEntries(inventory.sourceFiles, trackedSourceInventory(identity.dsh), 'DSH source checkout')
  const receipt = {
    schemaVersion: dshBuildReceiptSchema,
    kind: 'agent-pi-dsh-official-build',
    dshCommit: identity.commit,
    dshVersion: identity.version,
    dshPin: identity.pin,
    buildCommands: dshBuildCommands,
    sourceFiles: inventory.sourceFiles,
    artifacts: inventory.artifacts,
  }
  const destination = resolve(receiptPath)
  mkdirSync(dirname(destination), { recursive: true })
  writeFileSync(destination, `${JSON.stringify(receipt, null, 2)}\n`)
  return receipt
}

export function buildDshWithReceipt({ dshRoot, productRoot, receiptPath }) {
  const identity = assertExactCleanDsh(dshRoot, productRoot)
  const corepackPnpm = join(dirname(process.execPath), 'node_modules', 'corepack', 'dist', 'pnpm.js')
  const pnpm = process.platform === 'win32' ? process.execPath : 'pnpm'
  const prefix = process.platform === 'win32' ? [corepackPnpm] : []
  if (process.platform === 'win32' && !existsSync(corepackPnpm)) {
    throw new Error(`Corepack pnpm launcher missing: ${corepackPnpm}`)
  }
  // rc.2 adds this test output but its cleaner only accepts /types outputs.
  // Execute a temporary, narrowly adapted copy; never modify tracked DSH source.
  const cleanAdapter = join(identity.dsh, 'scripts', '.agent-pi-clean-rc2.ts')
  if (existsSync(cleanAdapter)) throw new Error(`unexpected cleaner adapter already exists: ${cleanAdapter}`)
  writeFileSync(cleanAdapter, adaptRc2Cleaner(readFileSync(join(identity.dsh, 'scripts', 'clean.ts'), 'utf8')), { flag: 'wx' })
  try {
    run(process.execPath, [join(identity.dsh, 'node_modules', 'tsx', 'dist', 'cli.mjs'), cleanAdapter], { cwd: identity.dsh, stdio: 'inherit' })
  } finally {
    rmSync(cleanAdapter)
  }
  run(pnpm, [...prefix, 'run', 'build'], { cwd: identity.dsh, stdio: 'inherit' })
  const receipt = writeDshBuildReceipt({ dshRoot: identity.dsh, productRoot, receiptPath })
  verifyDshBuildReceipt({ dshRoot: identity.dsh, productRoot, receiptPath, requireGit: true })
  return receipt
}

function assertEntries(actual, expected, label) {
  if (!Array.isArray(actual) || actual.length !== expected.length) {
    throw new Error(`${label} inventory length mismatch`)
  }
  for (let index = 0; index < expected.length; index += 1) {
    const left = actual[index]
    const right = expected[index]
    if (left?.path !== right.path || left?.bytes !== right.bytes || left?.sha256 !== right.sha256) {
      throw new Error(`${label} hash mismatch for ${right.path}`)
    }
  }
}

function assertInstalledEntries(actual, expected, label) {
  const present = new Set(actual.map((entry) => entry.path))
  for (const entry of expected) {
    if (!present.has(entry?.path)) {
      throw new Error(`${label} missing receipted file: ${entry?.path}`)
    }
  }
  assertEntries(actual, expected, label)
}

export function verifyDshBuildReceipt({ dshRoot, productRoot, receiptPath, requireGit = false, installed = false }) {
  const dsh = resolve(dshRoot)
  const product = resolve(productRoot)
  const destination = resolve(receiptPath)
  if (!existsSync(destination)) throw new Error(`DSH build receipt missing: ${destination}`)
  const receipt = JSON.parse(readFileSync(destination, 'utf8'))
  const pin = readFileSync(join(product, 'DSH_PIN'), 'utf8').trim()
  const version = JSON.parse(readFileSync(join(dsh, 'package.json'), 'utf8')).version
  if (receipt.schemaVersion !== dshBuildReceiptSchema || receipt.kind !== 'agent-pi-dsh-official-build') {
    throw new Error('unsupported DSH build receipt')
  }
  if (receipt.dshCommit !== expectedDshCommit || receipt.dshPin !== pin || pin !== expectedDshCommit) {
    throw new Error(`DSH build receipt commit/pin mismatch; expected ${expectedDshCommit}`)
  }
  if (receipt.dshVersion !== expectedDshVersion || version !== expectedDshVersion) {
    throw new Error(`DSH build receipt version mismatch; expected ${expectedDshVersion}`)
  }
  if (JSON.stringify(receipt.buildCommands) !== JSON.stringify(dshBuildCommands)) {
    throw new Error('DSH build receipt command list mismatch')
  }
  let expectedPaths
  if (installed) {
    for (const [label, entries] of [['DSH source', receipt.sourceFiles], ['DSH artifact', receipt.artifacts]]) {
      if (!Array.isArray(entries) || entries.length === 0) throw new Error(`${label} receipt has no file inventory`)
    }
    // Only compare paths discovered by the bounded walk. Never open a path
    // supplied directly by the receipt.
    expectedPaths = new Set([...receipt.sourceFiles, ...receipt.artifacts].map(entry => entry?.path))
  }
  const inventory = runtimeInventory(dsh, expectedPaths)
  if (requireGit) {
    const identity = assertExactCleanDsh(dsh, product)
    assertEntries(inventory.sourceFiles, trackedSourceInventory(identity.dsh), 'DSH source checkout')
  }
  if (installed) {
    assertInstalledEntries(inventory.sourceFiles, receipt.sourceFiles, 'DSH source')
    assertInstalledEntries(inventory.artifacts, receipt.artifacts, 'DSH artifact')
  } else {
    assertEntries(receipt.sourceFiles, inventory.sourceFiles, 'DSH source')
    assertEntries(receipt.artifacts, inventory.artifacts, 'DSH artifact')
  }
  return receipt
}

function value(args, name) {
  const index = args.indexOf(`--${name}`)
  if (index === -1 || index + 1 >= args.length) throw new Error(`missing --${name}`)
  return args[index + 1]
}

export function main(args = process.argv.slice(2)) {
  const command = args[0]
  if (!['build', 'verify', 'verify-installed'].includes(command)) {
    throw new Error('Usage: dsh-build-receipt.mjs <build|verify|verify-installed> --dsh <dir> --product <dir> --receipt <file> [--source]')
  }
  const options = {
    dshRoot: value(args, 'dsh'),
    productRoot: value(args, 'product'),
    receiptPath: value(args, 'receipt'),
  }
  if (command === 'build') buildDshWithReceipt(options)
  else verifyDshBuildReceipt({ ...options, requireGit: args.includes('--source'), installed: command === 'verify-installed' })
  process.stdout.write(`DSH ${expectedDshVersion} ${command} receipt verified\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'verify-installed') {
    try {
      main()
    } catch (error) {
      // NSIS captures a bounded amount of output. Put the actual error and
      // receipted path before the stack so they survive in the failure log.
      process.stderr.write(`${error.message}\n${error.stack || ''}\n`)
      process.exitCode = 1
    }
  } else main()
}
