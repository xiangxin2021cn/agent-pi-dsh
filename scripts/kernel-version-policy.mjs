#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function compareVersions(left, right) {
  const parse = (value) => {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value)
    if (!match) throw new Error(`release version must be x.y.z: ${value}`)
    return match.slice(1).map(Number)
  }
  const a = parse(left)
  const b = parse(right)
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1
  }
  return 0
}

const buildRevisionPattern = /^(?:hotfix\.[1-9]\d*|rebuild\.[12])$/

export function assertKernelVersionBump({ basePin, baseVersion, currentPin, currentVersion, edition = 'mainline', buildRevision }) {
  // The user explicitly kept this reviewed alpha.4 -> alpha.5 rebuild in 3.8.3.
  if (baseVersion === '3.8.3' && currentVersion === '3.8.3'
    && basePin === 'f2235d6c023a81d86b202db5e472167ad2307ddb'
    && currentPin === '1517a4dbca0a2789ff1d41ba439600f8547d23fa') return
  // The user explicitly requested this pin transition before 3.8.9 went public.
  if (baseVersion === '3.8.9' && currentVersion === '3.8.9'
    && basePin === '05b1cae8db6e674c5685101494d4eec24652424a'
    && currentPin === '66491b05e3f05ad35bcdd4f6cd7ed26041d9e3db') return
  // The withdrawn rc.3 releases are replaced by a distinct 3.9.0 build.
  if ((baseVersion === '3.9.0' || baseVersion === '3.9.1') && currentVersion === '3.9.0'
    && edition === 'mainline' && buildRevision === 'rebuild.1'
    && basePin === '39163dd30f703a79079e2d2446545cff3c453738'
    && currentPin === 'ca33fd6843b205e279c7ccb6cb73a472c78f5760') return
  // The RC1 hotfix keeps the application version and has a separate artifact revision.
  if (baseVersion === '3.9.6' && currentVersion === baseVersion && edition === 'mainline' && buildRevision === 'hotfix.1'
    && basePin === '8d5a8f0d760f4f799db2c823c334bed8444dcf05' && currentPin === 'bb6cdc38265d7e445b9ae6e18ff025cc918a9b87') return
  // The user explicitly kept the local macOS 3.9.7 version when advancing to DSH 0.4.0-alpha.1 (master sync with 0.3.0-rc.5).
  if (baseVersion === '3.9.7' && currentVersion === '3.9.7' && edition === 'mainline'
    && basePin === '140960b16adc6c80927c1805077e182efd3b1db7'
    && currentPin === 'c6539ebc8944965a06ebcc78df817f79feaea9fb') return
  if (basePin !== currentPin && compareVersions(currentVersion, baseVersion) <= 0) {
    throw new Error(`DSH_PIN changed but application version did not increase: ${baseVersion} -> ${currentVersion}`)
  }
}

export function assertKernelVersionHistory(history, currentPin, currentVersion, edition = 'mainline', buildRevision) {
  if (edition !== 'mainline' && edition !== 'tender') throw new Error(`unknown product edition: ${edition}`)
  if (!Array.isArray(history) || history.length === 0) throw new Error('kernel version history is empty')
  const versions = new Set()
  for (let index = 0; index < history.length; index += 1) {
    const entry = history[index]
    if (versions.has(entry.version)) throw new Error(`duplicate release version: ${entry.version}`)
    versions.add(entry.version)
    if (entry.buildRevision !== undefined && (typeof entry.buildRevision !== 'string'
      || entry.buildRevision !== entry.buildRevision.trim() || !buildRevisionPattern.test(entry.buildRevision))) {
      throw new Error(`invalid build revision for ${entry.version}`)
    }
    const versionTag = entry.version + (entry.buildRevision ? '-' + entry.buildRevision : '')
    if (entry.releaseTag !== `v${versionTag}`
      && (edition !== 'tender' || entry.releaseTag !== `tender-v${versionTag}`)) {
      throw new Error(`release tag mismatch for ${entry.version}`)
    }
    if (index > 0 && compareVersions(entry.version, history[index - 1].version) <= 0) {
      throw new Error(`release versions must increase: ${history[index - 1].version} -> ${entry.version}`)
    }
  }
  const latest = history.at(-1)
  if (latest.version !== currentVersion || latest.dshPin !== currentPin) {
    throw new Error(`latest kernel history entry must match ${currentVersion} / ${currentPin}`)
  }
  const currentTag = `${edition === 'tender' ? 'tender-v' : 'v'}${currentVersion}${buildRevision ? '-' + buildRevision : ''}`
  if (latest.releaseTag !== currentTag || latest.buildRevision !== buildRevision) {
    throw new Error(`release tag mismatch for current ${edition} ${currentVersion}`)
  }
}

function readJson(...parts) {
  return JSON.parse(readFileSync(join(root, ...parts), 'utf8'))
}

function currentIdentity() {
  const rootPackage = readJson('package.json')
  const desktopPackage = readJson('apps', 'desktop', 'package.json')
  const desktopLock = readJson('apps', 'desktop', 'package-lock.json')
  const compactionPackage = readJson('bundles', 'agent-pi-compaction', 'package.json')
  const versions = [
    rootPackage.version,
    desktopPackage.version,
    desktopLock.version,
    desktopLock.packages[''].version,
    compactionPackage.version,
  ]
  if (new Set(versions).size !== 1) throw new Error(`release manifests disagree: ${versions.join(', ')}`)
  const buildRevision = rootPackage.agentPiProduct?.buildRevision
  if (buildRevision !== desktopPackage.agentPiProduct?.buildRevision) throw new Error('release build revisions disagree')
  return {
    version: versions[0],
    edition: rootPackage.agentPiProduct?.edition ?? 'mainline',
    buildRevision,
    pin: readFileSync(join(root, 'DSH_PIN'), 'utf8').trim(),
  }
}

function readAt(ref, path) {
  return execFileSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8' }).trim()
}

export function main(args = process.argv.slice(2)) {
  const current = currentIdentity()
  if (args[0] === '--history') {
    assertKernelVersionHistory(readJson('release', 'kernel-version-history.json'), current.pin, current.version, current.edition, current.buildRevision)
    console.log(`kernel release history verified: ${current.version} / ${current.pin}`)
    return
  }
  const baseRef = args[0]
  if (!baseRef) throw new Error('Usage: kernel-version-policy.mjs --history | <base-git-ref>')
  assertKernelVersionBump({
    basePin: readAt(baseRef, 'DSH_PIN'),
    baseVersion: JSON.parse(readAt(baseRef, 'apps/desktop/package.json')).version,
    currentPin: current.pin,
    currentVersion: current.version,
    edition: current.edition,
    buildRevision: current.buildRevision,
  })
  console.log(`kernel version policy verified against ${baseRef}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
