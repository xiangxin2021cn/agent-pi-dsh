import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { helperDigest, stageMacCuaRelease, verifyMacCuaRelease } from './stage-macos-cua-release.mjs'
import { macSigningIgnore } from './sign-macos-release.mjs'

function temporary(t) {
  const path = mkdtempSync(join(tmpdir(), 'agent-pi-native-digest-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}

test('generation digest covers file names, bytes and executable bits but ignores dates and owner mode', t => {
  const root = temporary(t)
  mkdirSync(join(root, 'Contents'))
  const exe = join(root, 'Contents', 'test')
  writeFileSync(exe, 'fixture')
  chmodSync(exe, 0o700)
  const initial = helperDigest(root)
  chmodSync(exe, 0o755)
  assert.equal(helperDigest(root), initial)
  chmodSync(exe, 0o644)
  assert.notEqual(helperDigest(root), initial)
  chmodSync(exe, 0o755)
  writeFileSync(exe, 'revised')
  assert.notEqual(helperDigest(root), initial)
  writeFileSync(exe, 'fixture')
  writeFileSync(join(root, 'Contents', 'another'), '')
  assert.notEqual(helperDigest(root), initial)
})

test('generation digest rejects directory and file aliases', t => {
  const root = temporary(t)
  symlinkSync(root, join(root, 'loop'), 'dir')
  assert.throws(() => helperDigest(root), /link or special file/)
})

test('native installer refuses a different DSH source pin before opening the helper', t => {
  const dir = temporary(t)
  mkdirSync(join(dir, 'product'))
  writeFileSync(join(dir, 'product/DSH_PIN'), '0'.repeat(40))
  assert.throws(() => stageMacCuaRelease(dir, join(dir, 'missing')))
  assert.throws(() => verifyMacCuaRelease(dir))
})

test('osx-sign receives a single predicate that preserves the signed Mac helper and covers only its tree', t => {
  const root = temporary(t)
  const helper = join(root, 'DSH Computer Use.app')
  const sibling = helper + '.other.app'
  for (const dir of [helper, sibling]) {
    mkdirSync(dir)
    writeFileSync(join(dir, 'binary'), Buffer.from('cffaedfe00000000', 'hex'))
  }
  const ignore = macSigningIgnore(root, realpathSync(helper), [/\.skip$/, path => path.endsWith('.also')])
  assert.equal(typeof ignore, 'function')
  assert.equal(ignore(helper), true)
  assert.equal(ignore(join(helper, 'binary')), true)
  assert.equal(ignore(sibling), false)
  assert.equal(ignore(join(sibling, 'binary')), false)
  assert.equal(ignore(root + '.skip'), true)
  assert.equal(ignore(root + '.also'), true)
  assert.equal(ignore(root + '.app'), false)
  assert.equal(macSigningIgnore(root)(join(helper, 'binary')), false)
  assert.throws(() => macSigningIgnore(root, realpathSync(root) + '.app'))
})
