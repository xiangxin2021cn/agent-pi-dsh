import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const desktopPkg = join(root, 'apps/desktop/package.json')
const require = createRequire(desktopPkg)
const asar = require('@electron/asar')

const unpacked = process.argv[2]
const wanted = process.argv[3] || JSON.parse(readFileSync(desktopPkg, 'utf8')).version
if (!unpacked || !wanted) {
  throw new Error('usage: stamp-electron-asar-version.mjs <win-unpacked-dir> [version]')
}

const archive = join(unpacked, 'resources/app.asar')
const mainSrc = join(root, 'apps/desktop/main.mjs')
const dshWebUrlSrc = join(root, 'apps/desktop/dsh-web-url.mjs')
const preloadSrc = join(root, 'apps/desktop/preload.cjs')
const current = JSON.parse(asar.extractFile(archive, 'package.json').toString('utf8'))
const currentMain = asar.extractFile(archive, 'main.mjs')
let currentDshWebUrl
try {
  currentDshWebUrl = asar.extractFile(archive, 'dsh-web-url.mjs')
} catch {
  currentDshWebUrl = Buffer.alloc(0)
}
let currentPreload
try {
  currentPreload = asar.extractFile(archive, 'preload.cjs')
} catch {
  currentPreload = Buffer.alloc(0)
}
const wantedMain = readFileSync(mainSrc)
const wantedDshWebUrl = readFileSync(dshWebUrlSrc)
const wantedPreload = readFileSync(preloadSrc)
const helpers = ['agent-team-preferences.mjs', 'startup-diagnostics.mjs', 'update-download.mjs']
const helperBytes = helpers.map(name => [name, readFileSync(join(root, 'apps/desktop', name))])
const helpersOk = helperBytes.every(([name, bytes]) => {
  try { return asar.extractFile(archive, name).equals(bytes) } catch { return false }
})
const versionOk = current.version === wanted
const mainOk = Buffer.compare(currentMain, wantedMain) === 0
const dshWebUrlOk = Buffer.compare(currentDshWebUrl, wantedDshWebUrl) === 0
const preloadOk = Buffer.compare(currentPreload, wantedPreload) === 0
if (helpersOk && versionOk && mainOk && dshWebUrlOk && preloadOk) {
  process.stdout.write(`asar already ${wanted} with current desktop entry files\n`)
  process.exit(0)
}

const dir = mkdtempSync(join(tmpdir(), 'agent-pi-asar-'))
try {
  asar.extractAll(archive, dir)
  const manifestPath = join(dir, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  manifest.version = wanted
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  writeFileSync(join(dir, 'main.mjs'), wantedMain)
  writeFileSync(join(dir, 'dsh-web-url.mjs'), wantedDshWebUrl)
  rmSync(join(dir, 'preload.mjs'), { force: true })
  writeFileSync(join(dir, 'preload.cjs'), wantedPreload)
  for (const [name, bytes] of helperBytes) writeFileSync(join(dir, name), bytes)
  await asar.createPackage(dir, archive)
  const stamped = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (stamped.version !== wanted) {
    throw new Error(`asar stamp failed: still ${stamped.version}`)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}

process.stdout.write(`asar ${current.version} -> ${wanted} (desktop entry files synced)\n`)
