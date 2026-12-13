import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

import {
  assertKernelVersionBump,
  assertKernelVersionHistory,
  compareVersions,
} from './kernel-version-policy.mjs'

test('semantic release versions compare numerically', () => {
  assert.equal(compareVersions('3.5.2', '3.5.1'), 1)
  assert.equal(compareVersions('3.5.2', '3.5.2'), 0)
  assert.equal(compareVersions('3.6.0', '3.10.0'), -1)
})

test('a changed DSH pin requires a higher application version', () => {
  assert.throws(() => assertKernelVersionBump({
    basePin: 'old',
    baseVersion: '3.5.2',
    currentPin: 'new',
    currentVersion: '3.5.2',
  }), /did not increase/)
  assert.doesNotThrow(() => assertKernelVersionBump({
    basePin: 'old',
    baseVersion: '3.5.2',
    currentPin: 'new',
    currentVersion: '3.5.3',
  }))
})

test('the authorized 3.8.3 alpha.4 to alpha.5 rebuild may keep its product version', () => {
  const allowed = {
    basePin: 'f2235d6c023a81d86b202db5e472167ad2307ddb',
    baseVersion: '3.8.3',
    currentPin: '1517a4dbca0a2789ff1d41ba439600f8547d23fa',
    currentVersion: '3.8.3',
  }
  assert.doesNotThrow(() => assertKernelVersionBump(allowed))
  for (const rejected of [
    { ...allowed, basePin: 'unreviewed' },
    { ...allowed, currentPin: 'unreviewed' },
    { ...allowed, currentPin: 'a5e553a5ee04fc66bc264fd25b71a71668727115' },
    { ...allowed, basePin: allowed.currentPin, currentPin: allowed.basePin },
    { ...allowed, baseVersion: '3.8.2', currentVersion: '3.8.2' },
    { ...allowed, baseVersion: '3.8.4' },
    { ...allowed, currentVersion: '3.8.2' },
  ]) assert.throws(() => assertKernelVersionBump(rejected), /did not increase/)
})

test('the unpublished 3.8.9 draft may move only from alpha.3 to the reviewed rc.1 pin', () => {
  const allowed = {
    basePin: '05b1cae8db6e674c5685101494d4eec24652424a',
    baseVersion: '3.8.9',
    currentPin: '66491b05e3f05ad35bcdd4f6cd7ed26041d9e3db',
    currentVersion: '3.8.9',
  }
  assert.doesNotThrow(() => assertKernelVersionBump(allowed))
  assert.throws(() => assertKernelVersionBump({ ...allowed, currentPin: 'unreviewed' }), /did not increase/)
  assert.throws(() => assertKernelVersionBump({
    ...allowed, basePin: allowed.currentPin, currentPin: allowed.basePin,
  }), /did not increase/)
})

test('release history is increasing, unique, and matches the current identity', () => {
  const history = [
    { version: '3.5.1', dshPin: 'pin-a', releaseTag: 'v3.5.1' },
    { version: '3.5.2', dshPin: 'pin-b', releaseTag: 'v3.5.2' },
  ]
  assert.doesNotThrow(() => assertKernelVersionHistory(history, 'pin-b', '3.5.2'))
  assert.throws(() => assertKernelVersionHistory(history, 'pin-c', '3.5.2'), /must match/)
  assert.throws(() => assertKernelVersionHistory([...history, history[1]], 'pin-b', '3.5.2'), /duplicate/)
})

test('the 3.9.0 rebuild has its own tag and uses only the reviewed rc.4 sync pin', () => {
  const transition = {
    basePin: '39163dd30f703a79079e2d2446545cff3c453738',
    baseVersion: '3.9.1',
    currentPin: 'ca33fd6843b205e279c7ccb6cb73a472c78f5760',
    currentVersion: '3.9.0',
    buildRevision: 'rebuild.1',
  }
  assert.doesNotThrow(() => assertKernelVersionBump(transition))
  assert.throws(() => assertKernelVersionBump({ ...transition, buildRevision: undefined }), /did not increase/)
  assert.throws(() => assertKernelVersionBump({ ...transition, buildRevision: 'rebuild.2' }), /did not increase/)
  assert.doesNotThrow(() => assertKernelVersionBump({
    ...transition, baseVersion: '3.9.0', basePin: transition.currentPin, buildRevision: 'rebuild.2',
  }))
  assert.throws(() => assertKernelVersionBump({ ...transition, edition: 'tender' }), /did not increase/)
  assert.throws(() => assertKernelVersionBump({ ...transition, currentPin: 'unreviewed' }), /did not increase/)
  const history = [
    { version: '3.8.9', dshPin: 'stable-pin', releaseTag: 'v3.8.9' },
    { version: '3.9.0', buildRevision: 'rebuild.1', dshPin: transition.currentPin, releaseTag: 'v3.9.0-rebuild.1' },
  ]
  assert.doesNotThrow(() => assertKernelVersionHistory(history, transition.currentPin, '3.9.0', 'mainline', 'rebuild.1'))
  assert.throws(() => assertKernelVersionHistory(history, transition.currentPin, '3.9.0'), /release tag mismatch/)
  assert.throws(() => assertKernelVersionHistory([
    history[0], { ...history[1], releaseTag: 'v3.9.0' },
  ], transition.currentPin, '3.9.0', 'mainline', 'rebuild.1'), /release tag mismatch/)
  const nextBuild = { ...history[1], buildRevision: 'rebuild.2', releaseTag: 'v3.9.0-rebuild.2', supersedes: [history[1]] }
  assert.doesNotThrow(() => assertKernelVersionHistory([history[0], nextBuild], transition.currentPin, '3.9.0', 'mainline', 'rebuild.2'))
})

test('Tender retains inherited mainline and edition tags but requires its own current tag', () => {
  const history = [
    { version: '3.8.3', dshPin: 'pin-a', releaseTag: 'v3.8.3' },
    { version: '3.8.5', dshPin: 'pin-b', releaseTag: 'tender-v3.8.5' },
    { version: '3.8.6', dshPin: 'pin-c', releaseTag: 'tender-v3.8.6' },
  ]
  assert.doesNotThrow(() => assertKernelVersionHistory(history, 'pin-c', '3.8.6', 'tender'))
  assert.throws(() => assertKernelVersionHistory([
    ...history.slice(0, -1), { ...history.at(-1), releaseTag: 'v3.8.6' },
  ], 'pin-c', '3.8.6', 'tender'), /release tag mismatch/)
  assert.throws(() => assertKernelVersionHistory([...history, history.at(-1)], 'pin-c', '3.8.6', 'tender'), /duplicate/)
  assert.throws(() => assertKernelVersionHistory([history[1], history[0], history[2]], 'pin-c', '3.8.6', 'tender'), /must increase/)
  assert.throws(() => assertKernelVersionHistory(history, 'other-pin', '3.8.6', 'tender'), /must match/)
  assert.throws(() => assertKernelVersionHistory(history, 'pin-c', '3.8.5', 'tender'), /must match/)
})

test('edition history refuses foreign prefixes, mismatched tag versions and unknown editions', () => {
  const history = [
    { version: '3.8.5', dshPin: 'pin-a', releaseTag: 'v3.8.5' },
    { version: '3.8.6', dshPin: 'pin-b', releaseTag: 'v3.8.6' },
  ]
  assert.doesNotThrow(() => assertKernelVersionHistory(history, 'pin-b', '3.8.6', 'mainline'))
  for (const releaseTag of ['tender-v3.8.5', 'other-v3.8.5', 'v3.8.6']) {
    assert.throws(() => assertKernelVersionHistory([
      { ...history[0], releaseTag }, history[1],
    ], 'pin-b', '3.8.6', 'mainline'), /release tag mismatch/)
  }
  for (const releaseTag of ['other-v3.8.6', 'tender-v3.8.5', 'tender-v3.8.7']) {
    assert.throws(() => assertKernelVersionHistory([
      history[0], { ...history[1], releaseTag },
    ], 'pin-b', '3.8.6', 'tender'), /release tag mismatch/)
  }
  for (const edition of ['other', 'tender-v', '']) {
    assert.throws(() => assertKernelVersionHistory(history, 'pin-b', '3.8.6', edition), /unknown product edition/)
  }
})

test('history CLI validates the actual checked-out product manifests and history', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./kernel-version-policy.mjs', import.meta.url)), '--history'], {
    encoding: 'utf8', windowsHide: true,
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /kernel release history verified:/)
})

test('same-version RC1 only permits the reviewed mainline hotfix', () => {
  const revision = { baseVersion: '3.9.6', currentVersion: '3.9.6', edition: 'mainline', buildRevision: 'hotfix.1',
    basePin: '8d5a8f0d760f4f799db2c823c334bed8444dcf05', currentPin: 'bb6cdc38265d7e445b9ae6e18ff025cc918a9b87' }
  assertKernelVersionBump(revision)
  for (const diff of [{ edition: 'tender' }, { currentPin: 'other' }, { buildRevision: undefined }]) {
    assert.throws(() => assertKernelVersionBump({ ...revision, ...diff }), /version did not increase/)
  }
})
