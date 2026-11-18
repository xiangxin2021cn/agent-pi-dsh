import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  expectedDshCommit,
  expectedDshVersion,
  verifyCodexRuntime,
  verifyDshRuntime,
  verifyOfficeRuntime,
} from './verify-dsh-runtime.mjs'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'agent-pi-dsh-runtime-'))
  const dsh = join(root, 'deepseek-harness')
  const product = join(root, 'product')
  mkdirSync(join(dsh, 'packages', 'bundle', 'base'), { recursive: true })
  mkdirSync(join(dsh, 'packages', 'bundle', 'sdk-minimal'), { recursive: true })
  mkdirSync(product, { recursive: true })
  writeFileSync(join(product, 'package.json'), '{"agentPiProduct":{"edition":"tender"}}\n')
  writeFileSync(join(dsh, 'package.json'), JSON.stringify({ version: expectedDshVersion }) + '\n')
  const roots = [
    join(dsh, 'apps/cli'),
    ...['agent-team-profile', 'agent-team', 'tool-agent-team', 'client-ui-agent-team']
      .map(name => join(dsh, 'packages/experimental', name)),
    join(product, 'packages/business-core'), join(product, 'vendor/dsh-univer-office'),
  ]
  for (const path of roots) {
    mkdirSync(path, { recursive: true })
    writeFileSync(join(path, 'package.json'), '{}\n')
  }
  for (const bundle of ['base', 'sdk-minimal']) {
    writeFileSync(
      join(dsh, 'packages', 'bundle', bundle, 'package.json'),
      '{"dependencies":{"@deepseek-ai/dsh-session-persistence-jsonl":"workspace:^"}}\n',
    )
  }
  writeFileSync(join(product, 'DSH_PIN'), `${expectedDshCommit}\n`)
  const host = join(product, 'bundles', 'tender-host')
  const codex = join(host, 'node_modules', '@openai', 'codex')
  mkdirSync(join(codex, 'bin'), { recursive: true })
  writeFileSync(join(host, 'package.json'), '{"dependencies":{"@openai/codex":"0.153.4"}}\n')
  writeFileSync(join(codex, 'package.json'), '{"name":"@openai/codex","version":"0.153.4"}\n')
  writeFileSync(join(codex, 'bin', 'codex.js'), "console.log('codex-cli 0.153.4')\n")
  const office = join(dsh, 'packages/document/office-kit/node_modules/@deepseek-ai/libreoffice-kit')
  mkdirSync(office, { recursive: true })
  writeFileSync(join(office, 'package.json'), '{"exports":{"./cli":"./cli.js"}}\n')
  writeFileSync(join(office, 'cli.js'), 'console.log(JSON.stringify({backend:"native"}))\n')
  return { root, dsh, product }
}

test('Office gate rejects a missing optional platform engine despite a successful package install', (t) => {
  const { root, dsh } = fixture()
  t.after(() => rmSync(root, { recursive: true, force: true }))
  assert.equal(verifyOfficeRuntime(dsh).backend, 'native')
  writeFileSync(join(dsh, 'packages/document/office-kit/node_modules/@deepseek-ai/libreoffice-kit/cli.js'),
    'console.error("Installed LibreOfficeKit package is incomplete"); process.exit(1)\n')
  assert.throws(() => verifyOfficeRuntime(dsh), /official Office engine is unavailable.*incomplete/)
})

test('accepts the pinned JSONL runtime', () => {
  const { dsh, product } = fixture()
  assert.doesNotThrow(() => verifyDshRuntime(dsh, product))
})

test('accepts optional SQLite while the default bundles still only use JSONL', (t) => {
  const { root, dsh, product } = fixture()
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const sqlite = join(dsh, 'packages', 'session', 'session-persistence-sqlite')
  mkdirSync(sqlite, { recursive: true })
  writeFileSync(join(sqlite, 'package.json'), JSON.stringify({
    name: '@deepseek-ai/dsh-session-persistence-sqlite', version: expectedDshVersion,
  }))
  assert.doesNotThrow(() => verifyDshRuntime(dsh, product))
})

test('rejects SQLite as a dependency of either default JSONL bundle', (t) => {
  const { root, dsh, product } = fixture()
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const bundle of ['base', 'sdk-minimal']) {
    const manifest = join(dsh, 'packages', 'bundle', bundle, 'package.json')
    writeFileSync(manifest, '{"dependencies":{"@deepseek-ai/dsh-session-persistence-jsonl":"workspace:*","@deepseek-ai/dsh-session-persistence-sqlite":"workspace:*"}}\n')
    assert.throws(() => verifyDshRuntime(dsh, product), new RegExp(bundle + '.*SQLite session persistence'))
    writeFileSync(manifest, '{"dependencies":{"@deepseek-ai/dsh-session-persistence-jsonl":"workspace:*"}}\n')
  }
})

test('rejects a mismatched DSH version or product pin', () => {
  const { root, dsh, product } = fixture()
  for (const version of ['0.2.1-alpha.4', '0.2.1-alpha.5', '0.2.2-alpha.3']) {
    writeFileSync(join(dsh, 'package.json'), JSON.stringify({ version }) + '\n')
    assert.throws(() => verifyDshRuntime(dsh, product), error => error.message.includes(`expected ${expectedDshVersion}`))
  }

  const replacement = join(root, 'replacement')
  cpSync(dsh, replacement, { recursive: true })
  writeFileSync(join(replacement, 'package.json'), JSON.stringify({ version: expectedDshVersion }) + '\n')
  for (const pin of ['14bab4422b12ab80cd79de59e086c12888fe00be', 'a5e553a5ee04fc66bc264fd25b71a71668727115', 'f3803c96974ad4a94195fb97e5c637e9c2a3afe3', 'ce7073d51254c26cd63b22a60835b8f948deb447', '05b1cae8db6e674c5685101494d4eec24652424a']) {
    writeFileSync(join(product, 'DSH_PIN'), pin + '\n')
    assert.throws(() => verifyDshRuntime(replacement, product), /staged DSH_PIN/)
  }
  rmSync(root, { recursive: true, force: true })
})

test('native CLI check loads both modules from the staged JSONL consumer', (t) => {
  const { root, dsh, product } = fixture()
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const consumer = join(dsh, 'packages', 'session', 'session-persistence-jsonl')
  for (const name of ['@deepseek-ai/node-addon-system/flock', 'koffi']) {
    const moduleDir = join(consumer, 'node_modules', name)
    mkdirSync(moduleDir, { recursive: true })
    writeFileSync(join(moduleDir, 'index.js'), 'exports.tryLockExclusive = async () => {}\n')
  }
  const run = () => spawnSync(process.execPath, [
    join(import.meta.dirname, 'verify-dsh-runtime.mjs'), dsh, product, '--native',
  ], { encoding: 'utf8' })
  const valid = run()
  assert.equal(valid.status, 0, valid.stderr)
  writeFileSync(join(consumer, 'node_modules', '@deepseek-ai/node-addon-system/flock', 'index.js'), "throw new Error('native ABI mismatch')\n")
  const invalid = run()
  assert.notEqual(invalid.status, 0)
  assert.match(invalid.stderr, /native ABI mismatch/)
})

test('native CLI check fails if either staged dependency is absent', (t) => {
  const { root, dsh, product } = fixture()
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const result = spawnSync(process.execPath, [
    join(import.meta.dirname, 'verify-dsh-runtime.mjs'), dsh, product, '--native',
  ], { encoding: 'utf8' })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Cannot find module '@deepseek-ai\/node-addon-system\/flock'/)
})

test('Codex runtime gate rejects an old CLI, missing native executable, or mismatched executable version', (t) => {
  const { root, product } = fixture()
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const codex = join(product, 'bundles/tender-host/node_modules/@openai/codex')
  assert.equal(verifyCodexRuntime(product).version, '0.153.4')
  writeFileSync(join(codex, 'package.json'), '{"version":"0.149.1"}\n')
  assert.throws(() => verifyCodexRuntime(product), /exact dependency pin/)
  writeFileSync(join(codex, 'package.json'), '{"version":"0.153.4"}\n')
  for (const script of ["console.log('codex-cli 0.149.1')", 'process.exitCode = 1']) {
    writeFileSync(join(codex, 'bin/codex.js'), script)
    assert.throws(() => verifyCodexRuntime(product), /executable is missing, incompatible, or differs/)
  }
  rmSync(join(codex, 'bin/codex.js'))
  assert.throws(() => verifyCodexRuntime(product), /Cannot find module|Codex CLI executable is missing/)
})
