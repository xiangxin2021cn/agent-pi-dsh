import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { verifyDistributionRuntime } from './dsh-distribution-policy.mjs'

const pkg = '@deepseek-ai/dsh-cua-macos'
const pin = 'c6539ebc8944965a06ebcc78df817f79feaea9fb'
const consumers = ['node_modules/.pnpm', 'packages/bundle/web-app', 'packages/computer-use/cua-mcp']
const requirement = '-R=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists'
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const hash = file => createHash('sha256').update(readFileSync(file)).digest()
const run = (file, args) => execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

// Match build_app.py's immutable generation digest, including executable bits.
export function helperDigest(root) {
  const digest = createHash('sha256')
  function visit(directory) {
    assert(lstatSync(directory).isDirectory())
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name), stat = lstatSync(path)
      if (stat.isDirectory()) visit(path)
      else {
        assert(stat.isFile(), 'Unexpected link or special file inside the helper')
        digest.update(relative(root, path)).update('\0').update(hash(path))
        digest.update(Buffer.from([stat.mode & 0o111 ? 1 : 0]))
      }
    }
  }
  visit(root)
  return digest.digest('hex')
}

function inspectHelper(directory) {
  const { bundle } = readJson(join(directory, 'current.json'))
  assert.match(bundle, /^[a-f0-9]{64}$/)
  const helper = join(directory, bundle, 'DSH Computer Use.app')
  assert.equal(realpathSync(helper), helper)
  assert.equal(helperDigest(helper), bundle, 'The helper changed after upstream signed it')
  for (const item of [helper, join(helper, 'Contents/Helpers/dsh-app-cast-helper')]) {
    run('/usr/bin/codesign', ['--verify', '--deep', '--strict', requirement, item])
  }
  for (const binary of ['MacOS/dsh-cua-native', 'Helpers/dsh-app-cast-helper']) {
    assert.equal(run('/usr/bin/lipo', ['-archs', join(helper, 'Contents', binary)]), 'arm64')
  }
  return { bundle, helper }
}

function locations(runtime) {
  const dsh = join(runtime, 'deepseek-harness'), product = join(runtime, 'product')
  assert.equal(realpathSync(runtime), runtime)
  assert.equal(readFileSync(join(product, 'DSH_PIN'), 'utf8').trim(), pin)
  assert.equal(readJson(join(dsh, 'DSH-BUILD-RECEIPT.json')).dshCommit, pin)
  const source = join(dsh, 'packages/computer-use/cua-macos')
  const installed = join(dsh, 'node_modules', pkg)
  for (const dir of [product, source, dirname(installed)]) assert.equal(realpathSync(dir), dir)
  const manifest = readJson(join(source, 'package.json'))
  assert.equal(manifest.name, pkg)
  assert.equal(manifest.version, '0.4.0-alpha.1')
  assert(!existsSync(join(source, 'native/.build')), 'Start with a clean Mac staging directory')
  const links = consumers.map(base => join(dsh, base, 'node_modules', pkg))
  for (const path of links) {
    assert.equal(realpathSync(dirname(path)), dirname(path))
    assert(lstatSync(path).isSymbolicLink())
  }
  return { dsh, product, source, installed, links, bin: join(installed, 'native/bin/darwin-arm64') }
}

export function verifyMacCuaRelease(runtime) {
  const { dsh, source, installed, links, bin } = locations(runtime)
  assert.equal(realpathSync(installed), installed)
  assert.equal(realpathSync(join(installed, 'node_modules')), join(source, 'node_modules'))
  for (const file of ['package.json', 'lib/index.js']) assert(hash(join(source, file)).equals(hash(join(installed, file))))
  for (const link of links) assert.equal(realpathSync(link), installed)
  for (const consumer of consumers.slice(1)) {
    const require = createRequire(join(dsh, consumer, 'package.json'))
    assert.equal(realpathSync(require.resolve(pkg)), join(installed, 'lib/index.js'))
  }
  assert(!existsSync(join(installed, 'native/.build')))
  return inspectHelper(bin)
}

// The upstream detector compiles on every launch from packages/computer-use/cua-macos.
// Install the exact built module like a registry dependency. Leave upstream's workspace,
// its CLI install anchor, compiler artifacts and all source hashes unchanged.
export function stageMacCuaRelease(runtime, directory) {
  const { dsh, product, source, installed, links, bin } = locations(runtime)
  assert(!lstatSync(installed, { throwIfNoEntry: false }))
  for (const path of links) assert.equal(realpathSync(path), source)
  const { bundle, helper } = inspectHelper(realpathSync(directory))
  verifyDistributionRuntime(dsh, product)
  const copy = (from, to) => cpSync(from, to, { recursive: true, verbatimSymlinks: true, errorOnExist: true, force: false })
  mkdirSync(installed)
  for (const file of ['package.json', 'lib', 'locale', 'README.md', 'README.zh.md']) copy(join(source, file), join(installed, file))
  symlinkSync(relative(installed, join(source, 'node_modules')), join(installed, 'node_modules'))
  mkdirSync(join(bin, bundle), { recursive: true })
  copy(join(directory, 'current.json'), join(bin, 'current.json'))
  copy(helper, join(bin, bundle, 'DSH Computer Use.app'))
  function normalize(dir) {
    chmodSync(dir, 0o755)
    for (const name of readdirSync(dir)) {
      const path = join(dir, name), stat = lstatSync(path)
      if (stat.isDirectory()) normalize(path)
      else if (stat.isFile()) chmodSync(path, stat.mode & 0o111 ? 0o755 : 0o644)
      else assert.equal(path, join(installed, 'node_modules'))
    }
  }
  normalize(installed)
  for (const path of links) {
    const temporary = path + '.mac-release'
    symlinkSync(relative(dirname(path), installed), temporary)
    renameSync(temporary, path)
  }
  const verified = verifyMacCuaRelease(runtime)
  verifyDistributionRuntime(dsh, product, { seal: true })
  verifyDistributionRuntime(dsh, product)
  return verified
}

export function prepareMacCuaRelease(runtime, identity) {
  const { source, installed } = locations(runtime)
  if (existsSync(installed)) return verifyMacCuaRelease(runtime)
  if (process.env.AGENT_PI_MACOS_CUA_RELEASE_DIR) {
    return stageMacCuaRelease(runtime, realpathSync(process.env.AGENT_PI_MACOS_CUA_RELEASE_DIR))
  }
  assert(identity && !identity.startsWith('-'))
  const scratch = mkdtempSync(join(tmpdir(), 'agent-pi-cua-'))
  try {
    const output = join(scratch, 'darwin-arm64')
    execFileSync('/usr/bin/xcrun', ['python3', '-I', '-B', join(source, 'native/build_app.py'),
      '--arch', 'arm64', '--variant', 'release', '--identity', identity,
      '--scratch-path', join(scratch, 'swift'), '--output-directory', output], { stdio: 'inherit' })
    return stageMacCuaRelease(runtime, output)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [mode, path, dir] = process.argv.slice(2)
  assert(process.platform === 'darwin' && path && (mode === 'verify' || mode === 'stage' && dir))
  const runtime = realpathSync(path)
  const result = mode === 'verify' ? verifyMacCuaRelease(runtime) : stageMacCuaRelease(runtime, realpathSync(dir))
  console.log(JSON.stringify({ generation: result.bundle, architecture: 'arm64', verified: true, consumers: consumers.length }))
}
