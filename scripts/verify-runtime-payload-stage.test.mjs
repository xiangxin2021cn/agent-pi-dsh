import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

const verifier = join(import.meta.dirname, 'verify-runtime-payload-stage.mjs')
const desktop = join(import.meta.dirname, '../apps/desktop')
const payloadSource = readFileSync(new URL('./pack-runtime-payload.mjs', import.meta.url), 'utf8')
const desktopCopyList = payloadSource.match(/for \(const file of \[([^\]]+)\]\)/)?.[1]
assert.ok(desktopCopyList, 'portable desktop copy list is required')
const desktopFiles = [...desktopCopyList.matchAll(/'([^']+)'/g)].map(match => match[1])
const pin = JSON.parse(readFileSync(new URL('../vendor/dsh-univer-office.pin', import.meta.url), 'utf8'))
const patch = readFileSync(new URL('./patch-univer-alpha1.mjs', import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const nativeClient = [
  'function PreviewCard(props) {',
  'const matched = selectUniverTurn(props);',
  '  const timeline = props.useChat((snapshot) => snapshot.timeline);',
  '}',
  'function apply(ctx) {',
  '  const uiConversation = ctx.get("uiConversation");',
  '  if (uiConversation === void 0) {',
  '    throw new Error("dsh-univer-office: active DSH Client exposes no uiConversation service");',
  '  }',
  '  uiConversation.events.register(univerTurnDefinition);',
  '}',
  'var inject = ["slots", "locale", "conversation", "uiConversation"];',
  'id: "univer-turn-preview",',
  ['0.6.2', '0.7.0'].includes(pin.version) ? 'settingsCtx.configForms.get(UNIVER_CONFIG_ENTRY_ID)' : 'forms.get(UNIVER_CONFIG_ENTRY_ID)',
  'name: "plugins.bundle.config",',
  '',
].join('\n')


function write(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function fixture(t, { withOffice = true } = {}) {
  const stage = mkdtempSync(join(tmpdir(), 'agent-pi-payload-stage-'))
  t.after(() => rmSync(stage, { recursive: true, force: true }))
  const product = join(stage, 'product')
  const plugin = join(product, 'vendor/dsh-univer-office')
  const files = [
    ['LICENSE', 'Apache License\nVersion 2.0, January 2004\n'],
    ['lib/index.js', 'export {}\n'], ['lib/client.js', nativeClient],
    ['artifacts/gateway.cjs', 'module.exports = {}\n'],
    ['artifacts/unit-content-worker.mjs', 'export {}\n'],
    ['artifacts/viewer/index.html', '<html><div id="app"></div></html>'],
    ['artifacts/render-machine/index.js', 'export {}\n'],
    ['skills/univer-sheet/SKILL.md', '# Univer sheet\n'],
    ['cordis.patch.yml', '- insert:\n    - id: univer\n      name: dsh-univer-office\n'],
    ['package.json', JSON.stringify({ name: pin.name, version: pin.version, license: pin.license, dsh: { bundle: { patch: './cordis.patch.yml' } } })],
  ]
  if (withOffice) {
    for (const [name, content] of files) write(join(plugin, name), content)
    write(join(plugin, 'AGENT-PI-VENDOR-RECEIPT.json'), JSON.stringify({
      schema: 'agent-pi-dsh/univer-office-vendor-receipt/v1',
      package: { name: pin.name, version: pin.version, license: pin.license }, source: pin.source,
      tarball: { url: pin.tarball, integrity: pin.integrity, shasum: pin.shasum, bytes: pin.archiveBytes, entries: pin.archiveEntries },
      compatibilityPatch: { path: 'scripts/patch-univer-alpha1.mjs', sha256: sha(patch) },
      patchedClient: { path: 'lib/client.js', sha256: sha(Buffer.from(nativeClient)) },
      files: files.map(([path, content]) => ({ path, size: Buffer.byteLength(content), sha256: sha(content) }))
        .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
    }))
  }
  write(join(product, 'vendor/dsh-univer-office.pin'), JSON.stringify(pin))
  write(join(product, 'scripts/patch-univer-alpha1.mjs'), patch)
  write(join(stage, 'deepseek-harness/package.json'), '{}\n')
  for (const file of desktopFiles.filter(file => file.endsWith('.mjs'))) {
    write(join(stage, 'desktop', file), readFileSync(join(desktop, file)))
  }
  return { stage, plugin }
}

function run(stage) {
  return spawnSync(process.execPath, [verifier, stage], {
    encoding: 'utf8',
    windowsHide: true,
  })
}

test('portable runtime payload validates its nested official Office source without platform dependencies', (t) => {
  const { stage } = fixture(t)
  const result = run(stage)
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.match(result.stdout, /runtime payload stage is portable/)
  const requiredModules = JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8')).build.files
    .filter(file => file.endsWith('.mjs'))
  for (const file of requiredModules) assert.ok(desktopFiles.includes(file), `portable desktop is missing ${file}`)
})

test('portable runtime payload rejects missing desktop entry and transitive imports', async (t) => {
  for (const file of ['main.mjs', 'dsh-web-url.mjs', 'product-identity.mjs']) await t.test(file, (t) => {
    const { stage } = fixture(t)
    rmSync(join(stage, 'desktop', file))
    const result = run(stage)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /runtime payload desktop module missing:/)
    assert.ok(result.stderr.includes(file))
  })
})

test('portable runtime payload stage rejects VCS and dependency trees', async (t) => {
  for (const forbidden of ['.git', 'node_modules']) await t.test(forbidden, (t) => {
    const { stage } = fixture(t)
    if (forbidden === '.git') write(join(stage, 'deepseek-harness/.git'), 'gitdir: elsewhere\n')
    else mkdirSync(join(stage, 'product/vendor/plugin/node_modules'), { recursive: true })
    const result = run(stage)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /runtime payload contains forbidden entry:/)
    assert.ok(result.stderr.includes(forbidden))
  })
})

test('portable runtime payload still rejects missing or modified official Office files', async (t) => {
  for (const mutation of ['missing-viewer', 'modified-gateway']) await t.test(mutation, (t) => {
    const { stage, plugin } = fixture(t)
    if (mutation === 'missing-viewer') rmSync(join(plugin, 'artifacts/viewer/index.html'))
    else write(join(plugin, 'artifacts/gateway.cjs'), 'modified')
    const result = run(stage)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /missing receipted file|mismatch/)
  })
})


test('3.9.3 mainline portable runtime accepts Office on demand and rejects bundled components', async (t) => {
  for (const bundled of [null, 'product/vendor/dsh-univer-office/package.json', 'deepseek-harness/vendor/@univerjs-pro/exchange-client/package.json']) await t.test(bundled ?? 'Office on demand', (t) => {
    const { stage } = fixture(t, { withOffice: false })
    write(join(stage, 'product/package.json'), JSON.stringify({ version: '3.9.3', agentPiProduct: { edition: 'mainline' } }))
    if (bundled) write(join(stage, bundled), '{}')
    const result = run(stage)
    if (bundled) {
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /contains a bundled Office component/)
    } else {
      assert.equal(result.status, 0, result.stderr || result.stdout)
    }
  })
})
