import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import { assertCadIntegrationUnchanged, CAD_INPUT_PATHS } from './cad-integration-compatibility.mjs'

const cli = fileURLToPath(new URL('./cad-integration-compatibility.mjs', import.meta.url))

function write(path, contents) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
}

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commit(root) {
  git(root, 'add', '.')
  git(root, 'commit', '-qm', 'fixture')
  return git(root, 'rev-parse', 'HEAD')
}

function fixture(t, missingPath) {
  const directory = mkdtempSync(join(tmpdir(), 'agent-pi-cad-compatibility-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const root = join(directory, 'checkout')
  mkdirSync(root)
  git(root, 'init', '-q')
  git(root, 'config', 'user.name', 'CAD Compatibility Test')
  git(root, 'config', 'user.email', 'cad@example.invalid')
  for (const path of CAD_INPUT_PATHS) {
    if (path === missingPath) continue
    write(join(root, path === 'tools/mlightcad-poc' ? `${path}/src/viewer.js` : path),
      path === 'package.json' ? '{"version":"3.6.2","license":"GPL-3.0-only"}\n' : `fixture ${path}\n`)
  }
  const sourceCommit = commit(root)
  const sourceTree = git(root, 'rev-parse', 'HEAD^{tree}')
  const manifest = {
    schema: 'agent-pi-dsh/cad-clean-build/v1',
    releaseVersion: '3.6.2',
    sources: { agentPiDshCadIntegration: { commit: sourceCommit, tree: sourceTree, tag: 'v3.6.2' } },
  }
  return { root, directory, manifest }
}

test('accepts the original CAD commit without changing its provenance', (t) => {
  const value = fixture(t)
  const before = structuredClone(value.manifest)
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.sourceCommit, proof.releaseCommit)
  assert.equal(proof.sourceTree, value.manifest.sources.agentPiDshCadIntegration.tree)
  assert.deepEqual(proof.inputPaths, CAD_INPUT_PATHS)
  assert.deepEqual(value.manifest, before)
})

test('permits installer and publication changes while retaining the original CAD commit', (t) => {
  const value = fixture(t)
  for (const path of [
    'scripts/nsis/setup.nsi', 'scripts/pack-win.ps1', 'scripts/pack-runtime-payload.mjs',
    'scripts/cad-integration-compatibility.mjs', 'release/publish-v3.6.2-release.mjs',
  ]) write(join(value.root, path), 'packaging repair\n')
  const releaseCommit = commit(value.root)
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.releaseCommit, releaseCommit)
  assert.equal(proof.sourceCommit, value.manifest.sources.agentPiDshCadIntegration.commit)
  assert.notEqual(proof.releaseCommit, proof.sourceCommit)
})

test('reuses original CAD source across an application-only version bump, rejecting dependency changes', (t) => {
  const value = fixture(t)
  const path = join(value.root, 'package.json')
  const original = readFileSync(path, 'utf8')
  const next = original.replace('3.6.2', '3.6.3')
  write(path, next)
  commit(value.root)
  const manifest = structuredClone(value.manifest)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, manifest.sources.agentPiDshCadIntegration.commit)
  assert.deepEqual(value.manifest, manifest)
  write(path, next.replace('"license"', '"dependencies":{"new-cad":"1.0.0"},"license"'))
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed.*package.json/)
})

test('permits only the Office notice section to change while retaining all CAD notices and provenance', (t) => {
  const value = fixture(t)
  const path = join(value.root, 'THIRD_PARTY_NOTICES.md')
  const before = '# Notices\n\n## Optional dsh-univer-office integration\n\nOld Office policy.\n\n## CAD\n\nOriginal CAD terms.\n'
  write(path, before)
  const source = value.manifest.sources.agentPiDshCadIntegration
  source.commit = commit(value.root)
  source.tree = git(value.root, 'rev-parse', 'HEAD^{tree}')
  const after = before.replace('Optional dsh-univer-office', 'dsh-univer-office').replace('Old Office policy.', 'Official Office distribution and original licenses.')
  write(path, after)
  commit(value.root)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, source.commit)
  write(path, after.replace('Original CAD terms.', 'Changed CAD terms.'))
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed.*THIRD_PARTY_NOTICES/)
})

test('permits one official Office runtime notice but rejects CAD edits and duplicate sections', (t) => {
  const value = fixture(t)
  const path = join(value.root, 'THIRD_PARTY_NOTICES.md')
  const before = '# Notices\n\n## dsh-univer-office integration\n\nOffice terms.\n\n## CAD\n\nOriginal CAD terms.\n'
  write(path, before)
  const source = value.manifest.sources.agentPiDshCadIntegration
  source.commit = commit(value.root)
  source.tree = git(value.root, 'rev-parse', 'HEAD^{tree}')
  const office = '\n## Official DSH Office runtime\n\nLibreOffice Kit MPL-2.0, independent of CAD.\n'
  write(path, before + office)
  commit(value.root)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, source.commit)
  for (const invalid of [(before + office).replace('Original CAD terms.', 'Changed CAD terms.'), before + office + office]) {
    write(path, invalid)
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed.*THIRD_PARTY_NOTICES/)
  }
})

test('permits the reviewed injector release provenance update but no unrelated notice edits', (t) => {
  const value = fixture(t)
  const path = join(value.root, 'THIRD_PARTY_NOTICES.md')
  const before = '# Notices\n\n## dsh-univer-office integration\n\nOffice terms.\n\n## dsh-super-injector\n\n`@dsh-external/dsh-super-injector` 0.3.1\nupstream `v0.3.1` release\ndsh-super-injector/tree/v0.3.1\n8b4099535976d1af85137ef9e93815cf14c3f094\n1dfa8623b09684343843150600c4a9c58f2da1d9d0edfff7134a24091c99db4e\n\n## CAD\n\nOriginal CAD terms.\n'
  write(path, before)
  const source = value.manifest.sources.agentPiDshCadIntegration
  source.commit = commit(value.root)
  source.tree = git(value.root, 'rev-parse', 'HEAD^{tree}')
  const after = before.replaceAll('0.3.1', '0.3.3')
    .replace('8b4099535976d1af85137ef9e93815cf14c3f094', 'f4ef59fb31439225abefe45d6e793235a2a9d5e0')
    .replace('1dfa8623b09684343843150600c4a9c58f2da1d9d0edfff7134a24091c99db4e', '355238fa8e51bc45c0801066af51e0e122f3b21411b193f601ee54e534391f48')
  write(path, after)
  commit(value.root)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, source.commit)
  write(path, after.replace('Original CAD terms.', 'Changed CAD terms.'))
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed.*THIRD_PARTY_NOTICES/)
})

test('permits one report-skill notice without permitting CAD notice changes or duplicate sections', (t) => {
  const value = fixture(t)
  const path = join(value.root, 'THIRD_PARTY_NOTICES.md')
  const before = '# Notices\n\n## dsh-univer-office integration\n\nOffice terms.\n\n## CAD\n\nOriginal CAD terms.\n'
  write(path, before)
  const source = value.manifest.sources.agentPiDshCadIntegration
  source.commit = commit(value.root)
  source.tree = git(value.root, 'rev-parse', 'HEAD^{tree}')
  const report = '## huashu-report\n\nMIT report skill, independent of CAD.\n\n'
  const after = before.replace('## dsh-univer-office', report + '## dsh-univer-office')
  write(path, after)
  commit(value.root)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, source.commit)
  for (const invalid of [after.replace('Original CAD terms.', 'Changed CAD terms.'), after + '\n' + report]) {
    write(path, invalid)
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed.*THIRD_PARTY_NOTICES/)
  }
})

test('permits reviewed studio and Office URL changes but rejects adjacent CAD and mode changes', (t) => {
  const value = fixture(t)
  const cases = [
    ['bundles/tender-web/src/client/file-preview-overlay.js',
      '          src: office.viewerUrl,\n// CAD route remains pinned\n',
      "import { scopeUniverViewerUrl } from './univer-viewer-url.js'\n\n          src: viewerUrl,\n// CAD route remains pinned\n"],
    ['bundles/tender-host/src/http.ts',
      "const BRAND_FILES = {\n  'logo.png': 'image/png',\n  'company.png': 'image/png',\n  'company-mark.png': 'image/png',\n}\n// CAD route remains pinned\n",
      "const BRAND_FILES = {\n  'logo.png': 'image/png',\n  'studio.png': 'image/png',\n}\n// CAD route remains pinned\n"],
    ['bundles/tender-web/src/client/styles.js',
      '.ap-nav-host,.ap-company,.ap-pi{width:100%;flex:none}\n.ap-company{display:flex;align-items:center;justify-content:center;padding:4px 2px 10px}\n.ap-company img{display:block;width:100%;height:auto;max-height:34px;object-fit:contain;object-position:center;user-select:none}\n[data-sidebar-collapsed] #ap-mount-company{display:none}\n[data-phase="hero"]::before,\n[data-phase="active"]::before,\n[data-phase="settling"]::before{\n  content:"";display:block;flex:none;box-sizing:border-box;\n  height:44px;margin:8px 24px 2px;pointer-events:none;\n  background:url("/api/agent-pi/brand/company.png?v=5") center / contain no-repeat;\n}\n.ap-cad{display:block}\n',
      '.ap-nav-host,.ap-studio,.ap-pi{width:100%;flex:none}\n.ap-studio{text-align:center;padding:4px 2px 10px;font-size:11px;color:var(--dsw-alias-label-secondary)}\n[data-sidebar-collapsed] #ap-mount-studio{display:none}\n.ap-cad{display:block}\n'],
  ]
  for (const [path, before] of cases) write(join(value.root, path), before)
  const source = value.manifest.sources.agentPiDshCadIntegration
  source.commit = commit(value.root)
  source.tree = git(value.root, 'rev-parse', 'HEAD^{tree}')
  for (const [path, , after] of cases) write(join(value.root, path), after)
  commit(value.root)
  const originalManifest = structuredClone(value.manifest)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, source.commit)
  assert.deepEqual(value.manifest, originalManifest)
  for (const [path, , after] of cases) {
    write(join(value.root, path), after + '// changed CAD integration\n')
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed/)
    write(join(value.root, path), after)
    commit(value.root)
    git(value.root, 'update-index', '--chmod=+x', path)
    git(value.root, 'commit', '-qm', 'changed shared file mode')
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed/)
    git(value.root, 'update-index', '--chmod=-x', path)
    git(value.root, 'commit', '-qm', 'restore shared file mode')
  }
})

test('permits exact reviewed 3.7.5 shared files while rejecting later CAD edits and mode changes', (t) => {
  const value = fixture(t)
  const repository = join(dirname(cli), '..')
  const paths = [
    'bundles/tender-host/src/http.ts',
    'bundles/tender-web/src/client/file-preview-overlay.js',
    'bundles/tender-web/src/client/styles.js',
  ]
  const read = (ref, path) => execFileSync('git', ['show', `${ref}:${path}`], {
    cwd: repository, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (const path of paths) write(join(value.root, path), read('1aef6820ebc450125788158a4b2d1706115cdd10', path))
  const source = value.manifest.sources.agentPiDshCadIntegration
  source.commit = commit(value.root)
  source.tree = git(value.root, 'rev-parse', 'HEAD^{tree}')
  const reviewed = new Map(paths.map(path => [path, read('b25c5dd78d6fd2ceb09dedfb29a9924ad0472dce', path)]))
  for (const [path, text] of reviewed) write(join(value.root, path), text)
  commit(value.root)
  const originalManifest = structuredClone(value.manifest)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, source.commit)
  assert.deepEqual(value.manifest, originalManifest)
  for (const [path, text] of reviewed) {
    write(join(value.root, path), text + '\n// changed CAD integration\n')
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed/)
    write(join(value.root, path), text)
    commit(value.root)
    git(value.root, 'update-index', '--chmod=+x', path)
    git(value.root, 'commit', '-qm', 'changed reviewed file mode')
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed/)
    git(value.root, 'update-index', '--chmod=-x', path)
    git(value.root, 'commit', '-qm', 'restore reviewed file mode')
  }
})

function reviewedHostFixture(t, review = '3.8.2-disk', extraShared = []) {
  const value = fixture(t)
  const repository = join(dirname(cli), '..')
  const shared = ['package.json', 'bundles/tender-host/src/http.ts', 'bundles/tender-web/src/client/file-preview-overlay.js',
    ...(['3.8.2-patched', '3.8.2-release', '3.8.2-browser', '3.8.3'].includes(review) ? ['THIRD_PARTY_NOTICES.md'] : []),
    ...(['3.8.2-browser', '3.8.3'].includes(review) ? ['bundles/tender-host/src/cad-viewer-assets.ts'] : []), ...extraShared]
  const added = [
    'bundles/tender-host/src/cad-convert.ts', 'bundles/tender-host/src/cad-convert-worker.mjs',
    'bundles/tender-host/package.json', 'bundles/tender-host/package-lock.json',
    ...(review !== '3.8.1' ? ['bundles/tender-host/src/cad-dxf-output.mjs', 'bundles/engineering-cad/src/reader.ts'] : []),
    ...(['3.8.2-disk', '3.8.2-patched', '3.8.2-release', '3.8.2-browser', '3.8.3'].includes(review) ? [
      'bundles/engineering-cad/src/plugin.ts', 'bundles/engineering-cad/src/dxf-disk-source.ts',
      'bundles/engineering-cad/src/cad-disk-index.ts', 'packages/engineering-cad/index.ts',
      'packages/engineering-cad/types.ts', 'packages/engineering-cad/matrix.ts',
    ] : []),
    ...(['3.8.2-patched', '3.8.2-release', '3.8.2-browser', '3.8.3'].includes(review) ? [
      'bundles/tender-host/src/cad-dwg-model-quality.mjs',
      'bundles/engineering-cad/src/cad-embedded.ts',
      ...['libredwg-web.mjs', 'libredwg-wasm-factory.mjs', 'libredwg-web.wasm', 'GPL-3.0.txt', 'CAD-HOST-CLEAN-BUILD.json', 'sources/Agent-Pi-DSH-3.8.2-CAD-host-corresponding-source.tar.gz'].map(path => 'bundles/tender-host/lib/cad-decoder/' + path),
      '.gitattributes', 'scripts/verify-engineering-runtime.mjs', 'scripts/cad-host-clean-release.mjs',
      'scripts/build-cad-host-clean.sh', 'scripts/cad-host-bit-position-overflow.patch',
      'scripts/cad-host-bit-position.test.c', 'scripts/cad-host-clean-pins.json',
    ] : []),
  ]
  if (['3.8.2-browser', '3.8.3'].includes(review)) added.push('scripts/cad-browser-decoder-release.mjs', 'scripts/cad-browser-decoder-release.json', 'bundles/tender-host/src/prompt.ts')
  for (const path of shared) {
    write(join(value.root, path), execFileSync('git', ['show', `1aef6820ebc450125788158a4b2d1706115cdd10:${path}`], {
      cwd: repository, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    }))
  }
  const source = value.manifest.sources.agentPiDshCadIntegration
  source.commit = commit(value.root)
  source.tree = git(value.root, 'rev-parse', 'HEAD^{tree}')
  const historical = {
    '3.8.1': 'v3.8.1',
    '3.8.2': '9fa77a2731bb4dc90cef4254faedfa6b682a18e9',
    '3.8.2-disk': '75142e3ba0f1e6a8598d9c6d52af0457780cfcd5',
    '3.8.2-patched': '4cbcc177b48e455246ed10a75bf391b2ef6e144e',
    '3.8.2-release': 'dc99fa96961dfff28fba93551d02b0f78a82cc2c',
    '3.8.2-browser': 'v3.8.2',
    '3.8.3': 'd78d89a37f7aa5e7ab1f3e841cc806c4ab44cca6',
  }[review]
  const raw = path => path.startsWith('bundles/tender-host/lib/cad-decoder/') || path === 'scripts/cad-host-bit-position-overflow.patch'
  const read = path => historical
    ? execFileSync('git', ['show', `${historical}:${path}`], { cwd: repository, encoding: raw(path) ? null : 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    : raw(path) ? readFileSync(join(repository, path)) : readFileSync(join(repository, path), 'utf8').replaceAll('\r\n', '\n')
  const reviewed = new Map([...shared, ...added].map(path => [path, read(path)]))
  for (const [path, contents] of reviewed) write(join(value.root, path), contents)
  commit(value.root)
  return { ...value, reviewed }
}

test('3.8.3 accepts only the reviewed host dependency patches and retains every CAD binary and source pin', (t) => {
  const value = reviewedHostFixture(t, '3.8.3')
  const before = structuredClone(value.manifest)
  const proof = assertCadIntegrationUnchanged(value)
  const previous = assertCadIntegrationUnchanged(reviewedHostFixture(t, '3.8.2-browser'))
  assert.equal(proof.hostExtension.review, '3.8.3-host-dependency-patches')
  assert.equal(proof.hostExtension.nativeViewerBuildInputsUnchanged, true)
  assert.deepEqual(Object.keys(proof.hostExtension.additionalFileHashes).filter(path =>
    proof.hostExtension.additionalFileHashes[path] !== previous.hostExtension.additionalFileHashes[path]).sort(), [
    'bundles/tender-host/package-lock.json', 'bundles/tender-host/package.json',
  ])
  assert.deepEqual(value.manifest, before)
  const path = 'bundles/tender-host/package-lock.json'
  const original = value.reviewed.get(path)
  const changed = JSON.parse(original)
  changed.packages['node_modules/@mlightcad/libredwg-web'].integrity += 'unreviewed'
  write(join(value.root, path), JSON.stringify(changed, null, 2) + '\n')
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
})

test('pins the reviewed streamed DWG host extension separately from the unchanged native viewer build', (t) => {
  const value = reviewedHostFixture(t, '3.8.2')
  const originalManifest = structuredClone(value.manifest)
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.hostExtension.review, '3.8.2-host-streamed-dxf')
  assert.equal(proof.hostExtension.nativeViewerBuildInputsUnchanged, true)
  assert.equal(Object.keys(proof.hostExtension.additionalFileHashes).length, 6)
  for (const path of ['bundles/tender-host/src/cad-dxf-output.mjs', 'bundles/engineering-cad/src/reader.ts']) assert.ok(proof.inputPaths.includes(path))
  assert.deepEqual(value.manifest, originalManifest)
  for (const [path, contents] of value.reviewed) {
    write(join(value.root, path), contents + '\n')
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed|reviewed CAD host extension differs/)
    write(join(value.root, path), contents)
    commit(value.root)
  }
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, originalManifest.sources.agentPiDshCadIntegration.commit)
})

test('pins the disk-index reader and its full dependency closure without changing native CAD provenance', (t) => {
  const value = reviewedHostFixture(t)
  const originalManifest = structuredClone(value.manifest)
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.hostExtension.review, '3.8.2-host-disk-index')
  assert.equal(proof.hostExtension.nativeViewerBuildInputsUnchanged, true)
  assert.equal(Object.keys(proof.hostExtension.additionalFileHashes).length, 12)
  const additions = [
    'bundles/engineering-cad/src/reader.ts', 'bundles/engineering-cad/src/plugin.ts',
    'bundles/engineering-cad/src/dxf-disk-source.ts', 'bundles/engineering-cad/src/cad-disk-index.ts',
    'packages/engineering-cad/index.ts', 'packages/engineering-cad/types.ts', 'packages/engineering-cad/matrix.ts',
  ]
  for (const path of additions) {
    assert.ok(proof.inputPaths.includes(path))
    const contents = value.reviewed.get(path)
    write(join(value.root, path), contents + '\n')
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
    write(join(value.root, path), contents)
    commit(value.root)
  }
  assert.deepEqual(value.manifest, originalManifest)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, originalManifest.sources.agentPiDshCadIntegration.commit)
})

test('pins the patched host binary, corresponding source and embedded linkage while retaining original CAD provenance', (t) => {
  const value = reviewedHostFixture(t, '3.8.2-patched')
  const originalManifest = structuredClone(value.manifest)
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.hostExtension.review, '3.8.2-host-patched-decoder-embedded')
  assert.equal(proof.hostExtension.nativeViewerBuildInputsUnchanged, true)
  assert.equal(Object.keys(proof.hostExtension.additionalFileHashes).length, 27)
  for (const path of [...Object.keys(proof.hostExtension.additionalFileHashes), 'THIRD_PARTY_NOTICES.md']) {
    assert.ok(proof.inputPaths.includes(path))
    const contents = value.reviewed.get(path)
    write(join(value.root, path), Buffer.isBuffer(contents) ? Buffer.concat([contents, Buffer.from('\n')]) : contents + '\n')
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed|reviewed CAD host extension differs/)
    write(join(value.root, path), contents)
    commit(value.root)
  }
  assert.deepEqual(value.manifest, originalManifest)
  assert.equal(assertCadIntegrationUnchanged(value).sourceCommit, originalManifest.sources.agentPiDshCadIntegration.commit)
})

test('rejects same-size binary changes to the patched WASM and corresponding source archive', (t) => {
  const value = reviewedHostFixture(t, '3.8.2-patched')
  for (const suffix of ['libredwg-web.wasm', 'sources/Agent-Pi-DSH-3.8.2-CAD-host-corresponding-source.tar.gz']) {
    const path = 'bundles/tender-host/lib/cad-decoder/' + suffix
    const original = value.reviewed.get(path)
    assert.ok(Buffer.isBuffer(original))
    const changed = Buffer.from(original)
    changed[128] ^= 1
    write(join(value.root, path), changed)
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
    write(join(value.root, path), original)
    commit(value.root)
  }
  assert.equal(assertCadIntegrationUnchanged(value).hostExtension.review, '3.8.2-host-patched-decoder-embedded')
})

test('rejects untracked and committed extra files in the patched decoder distribution', (t) => {
  const value = reviewedHostFixture(t, '3.8.2-patched')
  write(join(value.root, 'bundles/tender-host/lib/cad-decoder/unreviewed.mjs'), 'export default true\n')
  assert.throws(() => assertCadIntegrationUnchanged(value), /uncommitted changes/)
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
})

test('accepts the finalized patched converter closure and rejects a further converter edit', (t) => {
  const value = reviewedHostFixture(t, '3.8.2-patched')
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.hostExtension.review, '3.8.2-host-patched-decoder-embedded')
  assert.equal(Object.keys(proof.hostExtension.additionalFileHashes).length, 27)
  const path = 'bundles/tender-host/src/cad-convert.ts'
  write(join(value.root, path), value.reviewed.get(path) + '\n')
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
})

test('accepts the exact 3.8.2 release while retaining the historical patched decoder and source pins', (t) => {
  const value = reviewedHostFixture(t, '3.8.2-release')
  const originalManifest = structuredClone(value.manifest)
  const proof = assertCadIntegrationUnchanged(value)
  const historical = assertCadIntegrationUnchanged(reviewedHostFixture(t, '3.8.2-patched'))
  assert.equal(proof.hostExtension.review, '3.8.2-release-cad-observations-dependencies')
  assert.equal(historical.hostExtension.review, '3.8.2-host-patched-decoder-embedded')
  assert.equal(proof.hostExtension.nativeViewerBuildInputsUnchanged, true)
  assert.equal(Object.keys(proof.hostExtension.additionalFileHashes).length, 27)
  assert.deepEqual(Object.keys(proof.hostExtension.additionalFileHashes).filter(path =>
    proof.hostExtension.additionalFileHashes[path] !== historical.hostExtension.additionalFileHashes[path]).sort(), [
    'bundles/engineering-cad/src/plugin.ts', 'bundles/engineering-cad/src/reader.ts',
    'bundles/tender-host/package-lock.json', 'bundles/tender-host/package.json',
  ])
  assert.equal(proof.hostExtension.sharedFileHashes['THIRD_PARTY_NOTICES.md'][0], historical.hostExtension.sharedFileHashes['THIRD_PARTY_NOTICES.md'][0])
  assert.notEqual(proof.hostExtension.sharedFileHashes['THIRD_PARTY_NOTICES.md'][1], historical.hostExtension.sharedFileHashes['THIRD_PARTY_NOTICES.md'][1])
  assert.deepEqual(value.manifest, originalManifest)
})

test('rejects unreviewed CAD observation, dependency and notice changes after the 3.8.2 release review', (t) => {
  const value = reviewedHostFixture(t, '3.8.2-release')
  const jsonChange = (text, change) => { const json = JSON.parse(text); change(json); return JSON.stringify(json, null, 2) + '\n' }
  const changes = [
    ['bundles/engineering-cad/src/reader.ts', text => text.replace('dwg-export-coverage-gap', 'reviewed-export')],
    ['bundles/engineering-cad/src/plugin.ts', text => text.replace("version: '3.8.2'", "version: '3.8.3'")],
    ['bundles/tender-host/package.json', text => jsonChange(text, json => { json.dependencies['@mlightcad/data-model'] = '1.14.4' })],
    ['bundles/tender-host/package-lock.json', text => jsonChange(text, json => { json.packages['node_modules/@mlightcad/libredwg-web'].integrity += 'unreviewed' })],
    ['bundles/tender-host/package-lock.json', text => jsonChange(text, json => { json.packages['node_modules/@napi-rs/canvas'].version = '1.0.11' })],
    ['THIRD_PARTY_NOTICES.md', text => text.replace('distributed under GPL-3.0-only, with its license', 'distributed under MIT, with its license')],
    ['THIRD_PARTY_NOTICES.md', text => text.replace('official `dsh-univer-office` 0.3.7', 'official `dsh-univer-office` 0.3.8')],
  ]
  for (const [path, change] of changes) {
    const original = value.reviewed.get(path), changed = change(original)
    assert.notEqual(changed, original, path)
    write(join(value.root, path), changed)
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed|reviewed CAD host extension differs/, path)
    write(join(value.root, path), original)
    commit(value.root)
  }
  assert.equal(assertCadIntegrationUnchanged(value).hostExtension.review, '3.8.2-release-cad-observations-dependencies')
})

test('rejects changed decoder bytes and extra distributed files in the 3.8.2 release', (t) => {
  const value = reviewedHostFixture(t, '3.8.2-release')
  const path = 'bundles/tender-host/lib/cad-decoder/libredwg-web.wasm'
  const original = value.reviewed.get(path), changed = Buffer.from(original)
  changed[128] ^= 1
  write(join(value.root, path), changed)
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
  write(join(value.root, path), original)
  commit(value.root)
  write(join(value.root, 'bundles/tender-host/lib/cad-decoder/unreviewed.mjs'), 'export default true\n')
  assert.throws(() => assertCadIntegrationUnchanged(value), /uncommitted changes/)
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
})

test('rejects partial, dirty, missing and executable patched decoder helpers on historical and current extensions', (t) => {
  for (const path of ['bundles/tender-host/src/cad-dwg-model-quality.mjs', 'bundles/engineering-cad/src/cad-embedded.ts', 'scripts/cad-host-clean-pins.json']) {
    const historical = reviewedHostFixture(t)
    write(join(historical.root, path), 'unreviewed patched decoder helper\n')
    assert.throws(() => assertCadIntegrationUnchanged(historical), /uncommitted changes/)
    commit(historical.root)
    assert.throws(() => assertCadIntegrationUnchanged(historical), /host extension missing or mode changed|reviewed CAD host extension differs/)
    const value = reviewedHostFixture(t, '3.8.2-patched')
    git(value.root, 'rm', path)
    git(value.root, 'commit', '-qm', 'missing patched decoder helper')
    assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed/)
    write(join(value.root, path), value.reviewed.get(path))
    commit(value.root)
    git(value.root, 'update-index', '--chmod=+x', path)
    git(value.root, 'commit', '-qm', 'patched decoder helper executable bit changed')
    assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed/)
  }
})

test('rejects unreviewed disk helpers on the historical streamed extension and missing or executable disk helpers', (t) => {
  for (const path of ['bundles/engineering-cad/src/dxf-disk-source.ts', 'bundles/engineering-cad/src/cad-disk-index.ts']) {
    const historical = reviewedHostFixture(t, '3.8.2')
    write(join(historical.root, path), 'unreviewed disk helper\n')
    assert.throws(() => assertCadIntegrationUnchanged(historical), /uncommitted changes/)
    commit(historical.root)
    assert.throws(() => assertCadIntegrationUnchanged(historical), /host extension missing or mode changed|reviewed CAD host extension differs/)
    const value = reviewedHostFixture(t)
    git(value.root, 'rm', path)
    git(value.root, 'commit', '-qm', 'missing disk helper')
    assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed/)
    write(join(value.root, path), value.reviewed.get(path))
    commit(value.root)
    git(value.root, 'update-index', '--chmod=+x', path)
    git(value.root, 'commit', '-qm', 'disk helper executable bit changed')
    assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed/)
  }
})

test('retains the exact historical 3.8.1 host extension and original 3.6.2 CAD provenance', (t) => {
  const value = reviewedHostFixture(t, '3.8.1')
  const originalManifest = structuredClone(value.manifest)
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.hostExtension.review, '3.8.1-host-dwg-conversion')
  assert.equal(Object.keys(proof.hostExtension.additionalFileHashes).length, 4)
  assert.equal(proof.sourceCommit, originalManifest.sources.agentPiDshCadIntegration.commit)
  assert.deepEqual(value.manifest, originalManifest)
  const helper = 'bundles/tender-host/src/cad-dxf-output.mjs'
  write(join(value.root, helper), 'unreviewed stream helper\n')
  assert.throws(() => assertCadIntegrationUnchanged(value), /uncommitted changes/)
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
})

test('rejects dirty, removed and executable stream helper or engineering reader files', (t) => {
  for (const path of ['bundles/tender-host/src/cad-dxf-output.mjs', 'bundles/engineering-cad/src/reader.ts']) {
    const value = reviewedHostFixture(t)
    write(join(value.root, path), value.reviewed.get(path) + '\n')
    assert.throws(() => assertCadIntegrationUnchanged(value), /uncommitted changes/)
    write(join(value.root, path), value.reviewed.get(path))
    git(value.root, 'rm', path)
    git(value.root, 'commit', '-qm', 'missing reviewed stream integration')
    assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed|reviewed CAD host extension differs/)
    write(join(value.root, path), value.reviewed.get(path))
    commit(value.root)
    git(value.root, 'update-index', '--chmod=+x', path)
    git(value.root, 'commit', '-qm', 'reviewed stream integration executable bit changed')
    assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed/)
  }
})

test('rejects dirty, removed and executable converter files after the host extension review', (t) => {
  const value = reviewedHostFixture(t)
  const path = 'bundles/tender-host/src/cad-convert-worker.mjs'
  write(join(value.root, path), value.reviewed.get(path) + '\n')
  assert.throws(() => assertCadIntegrationUnchanged(value), /uncommitted changes/)
  write(join(value.root, path), value.reviewed.get(path))
  git(value.root, 'rm', path)
  git(value.root, 'commit', '-qm', 'missing converter')
  assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed/)
  write(join(value.root, path), value.reviewed.get(path))
  commit(value.root)
  git(value.root, 'update-index', '--chmod=+x', path)
  git(value.root, 'commit', '-qm', 'converter executable bit changed')
  assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed/)
})

test('rejects a partial host extension even when an individual shared file hash matches', (t) => {
  const value = reviewedHostFixture(t)
  const path = 'bundles/tender-host/src/http.ts'
  const original = execFileSync('git', ['show', `${value.manifest.sources.agentPiDshCadIntegration.commit}:${path}`], {
    cwd: value.root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  })
  write(join(value.root, path), original)
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs/)
})

for (const input of CAD_INPUT_PATHS) {
  test(`rejects a committed CAD input change: ${input}`, (t) => {
    const value = fixture(t)
    const path = input === 'tools/mlightcad-poc' ? `${input}/src/viewer.js` : input
    const current = readFileSync(join(value.root, path), 'utf8')
    write(join(value.root, path), `${current}\n`)
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), (error) =>
      error.message.includes('CAD inputs changed') && error.message.includes(path))
  })
}

test('rejects added, removed and executable-mode changes within the CAD tree', (t) => {
  for (const change of ['added', 'removed', 'mode']) {
    const value = fixture(t)
    const path = 'tools/mlightcad-poc/src/viewer.js'
    if (change === 'added') write(join(value.root, 'tools/mlightcad-poc/package-lock.json'), '{}\n')
    if (change === 'removed') {
      git(value.root, 'rm', path)
      write(join(value.root, 'tools/mlightcad-poc/src/another.js'), 'replacement\n')
    }
    if (change === 'mode') {
      git(value.root, 'update-index', '--chmod=+x', path)
      git(value.root, 'commit', '-qm', 'changed executable bit')
    } else commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed/)
  }
})

test('rejects missing required inputs even if both commits lack them', (t) => {
  const value = fixture(t, 'scripts/cad-clean-pins.json')
  assert.throws(() => assertCadIntegrationUnchanged(value), /required CAD input is missing.*cad-clean-pins/)
})

test('rejects missing or forged original Git identity and mismatched release identity', (t) => {
  const value = fixture(t)
  for (const [field, contents, message] of [
    ['commit', 'HEAD', /full original CAD source commit/],
    ['commit', '1'.repeat(40), /git rev-parse failed/],
    ['commit', value.manifest.sources.agentPiDshCadIntegration.tree, /git rev-parse failed/],
    ['tree', '2'.repeat(40), /recorded tree/],
    ['tag', 'v3.6.1', /release version\/tag/],
  ]) {
    const manifest = structuredClone(value.manifest)
    manifest.sources.agentPiDshCadIntegration[field] = contents
    assert.throws(() => assertCadIntegrationUnchanged({ ...value, manifest }), message)
  }
  assert.throws(() => assertCadIntegrationUnchanged({ ...value, manifest: { ...value.manifest, releaseVersion: '3.6.1' } }), /release version\/tag/)
  assert.throws(() => assertCadIntegrationUnchanged({ ...value, manifest: { ...value.manifest, schema: 'unknown' } }), /schema/)
})

test('rejects tracked and untracked dirty CAD inputs', (t) => {
  for (const path of ['tools/mlightcad-poc/src/viewer.js', 'tools/mlightcad-poc/src/untracked.js']) {
    const value = fixture(t)
    write(join(value.root, path), 'uncommitted input\n')
    assert.throws(() => assertCadIntegrationUnchanged(value), /uncommitted changes/)
  }
})

test('CLI reports the original and release commits and propagates input mismatches', (t) => {
  const value = fixture(t)
  write(join(value.root, 'scripts/installer-remove-univer-tree.mjs'), 'installer fix\n')
  const releaseCommit = commit(value.root)
  const path = join(value.directory, 'CAD-CLEAN-BUILD.json')
  write(path, JSON.stringify(value.manifest))
  const args = [cli, '--root', value.root, '--manifest', path, '--release-commit', releaseCommit]
  const run = () => spawnSync(process.execPath, args, { encoding: 'utf8', windowsHide: true })
  const result = run()
  assert.equal(result.status, 0, result.stderr)
  const proof = JSON.parse(result.stdout)
  assert.equal(proof.releaseCommit, releaseCommit)
  assert.equal(proof.sourceCommit, value.manifest.sources.agentPiDshCadIntegration.commit)
  assert.equal(readFileSync(path, 'utf8'), JSON.stringify(value.manifest))
  write(join(value.root, 'scripts/cad-clean-builder.Dockerfile'), 'changed toolchain\n')
  const failed = run()
  assert.notEqual(failed.status, 0)
  assert.match(failed.stderr, /uncommitted changes/)
})

test('accepts only the reviewed browser host decoder composition without changing the original viewer identity', (t) => {
  const value = reviewedHostFixture(t, '3.8.2-browser')
  const manifest = structuredClone(value.manifest)
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.hostExtension.review, '3.8.2-browser-host-decoder-integration')
  assert.equal(proof.hostExtension.nativeViewerBuildInputsUnchanged, true)
  assert.deepEqual(value.manifest, manifest)
  assert.equal(assertCadIntegrationUnchanged(reviewedHostFixture(t, '3.8.2-release')).hostExtension.review, '3.8.2-release-cad-observations-dependencies')
  const paths = ['bundles/tender-host/src/cad-viewer-assets.ts', 'bundles/tender-host/src/http.ts', 'scripts/cad-browser-decoder-release.mjs', 'scripts/cad-browser-decoder-release.json', 'scripts/verify-engineering-runtime.mjs', 'bundles/tender-host/src/prompt.ts']
  for (const path of paths) {
    const original = value.reviewed.get(path)
    write(join(value.root, path), original + '\n')
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed|reviewed CAD host extension differs/, path)
    write(join(value.root, path), original)
    commit(value.root)
  }
  git(value.root, 'rm', 'scripts/cad-browser-decoder-release.json')
  git(value.root, 'commit', '-qm', 'missing browser decoder binding')
  assert.throws(() => assertCadIntegrationUnchanged(value), /host extension missing or mode changed/)
})

test('3.8.8 mainline accepts its exact metadata and prior hotfix pairs, refusing later bytes and decoder changes', (t) => {
  const value = reviewedHostFixture(t, '3.8.3', ['bundles/tender-web/src/client/styles.js'])
  const repository = join(dirname(cli), '..')
  const paths = [...value.reviewed.keys(), 'bundles/engineering-cad/src/index.ts',
    'bundles/tender-web/src/client/cad-preview-context.js', 'bundles/tender-web/src/client/index.js']
  for (const path of paths) {
    const original = execFileSync('git', ['show', `v3.8.7:${path}`], {
      cwd: repository, maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    value.reviewed.set(path, original)
    write(join(value.root, path), original)
  }
  commit(value.root)
  const historical = assertCadIntegrationUnchanged(value)
  assert.equal(historical.hostExtension.review, '3.8.7-mainline-scoped-cad-preview')
  const changed = ['package.json', 'bundles/tender-web/src/client/file-preview-overlay.js', 'bundles/tender-web/src/client/index.js']
  // The immutable source of v3.8.7-hotfix.1, also available without that local tag.
  for (const path of changed) {
    const previous = execFileSync('git', ['show', `d170a7b3318ca59b490565f5b0aba5d10dbd67f4:${path}`], {
      cwd: repository, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    write(join(value.root, path), previous)
  }
  commit(value.root)
  const previousHotfix = assertCadIntegrationUnchanged(value)
  assert.equal(previousHotfix.hostExtension.review, '3.8.7-mainline-hotfix.1-cad-preview-recovery')
  for (const path of changed) {
    const previous = execFileSync('git', ['show', `0fd27e66bda542cafc7cc3ce1b5f4d889486d066:${path}`], {
      cwd: repository, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    write(join(value.root, path), previous)
  }
  commit(value.root)
  assert.equal(assertCadIntegrationUnchanged(value).hostExtension.review, '3.8.7-mainline-hotfix.2-runtime-baseline')
  changed.push('bundles/tender-host/package.json', 'bundles/tender-host/package-lock.json')
  for (const path of changed) {
    write(join(value.root, path), execFileSync('git', ['show', `d2dc18ced4cef7bdc06e8986853ca9631b917a8e:${path}`], {
      cwd: repository, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    }))
  }
  commit(value.root)
  assert.equal(assertCadIntegrationUnchanged(value).hostExtension.review, '3.8.7-mainline-hotfix.3-continuation-baseline')
  for (const path of changed) {
    write(join(value.root, path), execFileSync('git', ['show', `df043c7c4aeb0ce0552f16fc5b8806610cb175d1:${path}`], {
      cwd: repository, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    }))
  }
  commit(value.root)
  assert.equal(assertCadIntegrationUnchanged(value).hostExtension.review, '3.8.7-mainline-hotfix.4-oar-policy-baseline')
  for (const path of changed) {
    write(join(value.root, path), execFileSync('git', ['show', `5d7624326233445d07c3c28289edce9fc63c740d:${path}`], {
      cwd: repository, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    }))
  }
  commit(value.root)
  assert.equal(assertCadIntegrationUnchanged(value).hostExtension.review, '3.8.7-mainline-hotfix.5-fresh-runtime-baseline')
  for (const path of changed) {
    // This assertion checks the historical 3.8.8 release, independently of the active checkout.
    const current = execFileSync('git', ['show', `28888149e1249661945e17c29d9baf8a725712e1:${path}`], {
      cwd: repository, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    value.reviewed.set(path, current)
    write(join(value.root, path), current)
  }
  commit(value.root)
  const proof = assertCadIntegrationUnchanged(value)
  assert.equal(proof.hostExtension.review, '3.8.8-mainline-maintenance-baseline')
  const indexPath = changed[2]
  assert.equal(proof.hostExtension.additionalFileHashes[indexPath], '673ae2fed66e098fd3fea783ee58b5439d6c4344988ddb3dd5da4e893fdf95d7')
  const manifestChanges = [indexPath, changed[3], changed[4]]
  assert.deepEqual(Object.fromEntries(Object.entries(proof.hostExtension.additionalFileHashes).filter(([path]) => !manifestChanges.includes(path))), Object.fromEntries(Object.entries(historical.hostExtension.additionalFileHashes).filter(([path]) => !manifestChanges.includes(path))))
  assert.deepEqual(proof.hostExtension.sharedFileHashes[changed[1]], previousHotfix.hostExtension.sharedFileHashes[changed[1]])
  for (const path of [...changed, 'bundles/tender-host/lib/cad-decoder/libredwg-web.wasm']) {
    const original = value.reviewed.get(path)
    write(join(value.root, path), Buffer.concat([Buffer.from(original), Buffer.from('\n')]))
    commit(value.root)
    assert.throws(() => assertCadIntegrationUnchanged(value), /CAD inputs changed|reviewed CAD host extension differs/, path)
    write(join(value.root, path), original)
    commit(value.root)
  }
  write(join(value.root, 'bundles/tender-host/lib/cad-decoder/unreviewed-extra.mjs'), 'unreviewed runtime bytes\n')
  commit(value.root)
  assert.throws(() => assertCadIntegrationUnchanged(value), /reviewed CAD host extension differs.*unreviewed-extra/)
})
