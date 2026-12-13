import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { applyEntryPatches, parseEntryYaml } from '../vendor/deepseek-harness/vendor/include/lib/index.js'
const yamlRequire = createRequire(new URL('../vendor/deepseek-harness/packages/settings/settings/package.json', import.meta.url))
const { load: loadYaml } = createRequire(new URL('../vendor/deepseek-harness/vendor/include/package.json', import.meta.url))('js-yaml')

const sourceRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const univerPeerNames = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-attachment',
  '@deepseek-ai/dsh-host-webserver',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-settings',
  '@deepseek-ai/dsh-skill',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/schemastery',
]
const scriptNames = [
  'init-tender-profile.mjs',
  'migrate-profile-pnpm.mjs',
  'backup-schedule-v1.mjs',
  'macos-intel-capabilities.mjs',
  'workbench-plugin-defaults.mjs',
  'migrate-settings-017.mjs',
  'preset-bundle-017.mjs',
  'agent-teams-profile.mjs',
  'deepseek-model-capacities.mjs',
  'heal-agent-loop-settings.mjs',
  'patch-univer-alpha1.mjs',
  'univer-profile-migration.mjs',
  'univer-skill-sync.mjs',
  'migrate-legacy-agent-preset-sessions.mjs',
  'repair-professional-depth-sessions.mjs',
  'enable-desktop-web-fetch.mjs',
  'enable-desktop-codex.mjs',
  'enable-desktop-compaction.mjs',
]

function writeFixtureFile(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function writePackage(root, path, name, { bundle = true, lib = false } = {}) {
  writeFixtureFile(join(root, path, 'package.json'), `${JSON.stringify({
    name,
    version: '0.0.0-test',
    ...(bundle ? { dsh: { bundle: {} } } : {}),
  })}\n`)
  if (lib) writeFixtureFile(join(root, path, 'lib/index.js'), 'export {}\n')
}

function createFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'agent-pi-compaction-profile-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))

  for (const name of scriptNames) {
    const destination = join(root, 'scripts', name)
    mkdirSync(dirname(destination), { recursive: true })
    copyFileSync(join(sourceRoot, 'scripts', name), destination)
  }
  cpSync(
    join(sourceRoot, 'bundles/agent-pi-compaction'),
    join(root, 'bundles/agent-pi-compaction'),
    {
      recursive: true,
      // The initializer wires ignored runtime junctions here. They are host
      // state, not fixture input, and cpSync can crash while cloning them on
      // Windows. The fixture creates its own junctions against dsh-checkout.
      filter: (source) => !source.split(/[\\/]/).includes('node_modules'),
    },
  )

  writePackage(root, 'bundles/tender-host', 'dsh-tender-host')
  writeFixtureFile(join(root, 'bundles/tender-host/src/professional-depth-store.mjs'), readFileSync(join(sourceRoot, 'bundles/tender-host/src/professional-depth-store.mjs')))
  cpSync(join(sourceRoot, 'packages/professional-tasks'), join(root, 'packages/professional-tasks'), { recursive: true,
    filter: (source) => !source.split(/[\\/]/).includes('node_modules') })
  writePackage(root, 'bundles/tender-web', 'dsh-tender-web')
  for (const [name, folder] of [
    ['dsh-agent-pi-task-guide', 'task-guide'], ['dsh-agent-pi-workbench', 'workbench'], ['dsh-agent-pi-knowledge', 'knowledge'],
    ['dsh-agent-pi-engineering', 'engineering'], ['dsh-agent-pi-engineering-rebar', 'engineering-rebar'], ['dsh-agent-pi-china-tender', 'china-tender'],
    ['dsh-agent-pi-engineering-cad', 'engineering-cad'], ['dsh-agent-pi-engineering-pdf', 'engineering-pdf'], ['dsh-agent-pi-engineering-road', 'engineering-road'],
    ['dsh-agent-pi-engineering-bim', 'engineering-bim'],
    ['dsh-agent-pi-engineering-civil', 'engineering-civil'],
    ['dsh-agent-pi-engineering-delivery', 'engineering-delivery'],
    ...['tender', 'delivery', 'investment'].map(domain => ['dsh-agent-pi-workbench-' + domain, 'workbench-' + domain]),
  ]) writePackage(root, 'bundles/' + folder, name)
  writePackage(root, 'vendor/dsh-super-injector', '@dsh-external/dsh-super-injector', { lib: true })
  writePackage(root, 'vendor/dshmarket', 'dshmarket')
  copyFileSync(join(sourceRoot, 'vendor/dshmarket/compatibility.js'), join(root, 'vendor/dshmarket/compatibility.js'))
  writePackage(root, 'vendor/anysearch-dsh', '@anysearch/anysearch-dsh', { lib: true })

  const dsh = join(root, 'dsh-checkout')
  mkdirSync(join(dsh, 'packages/boot'), { recursive: true })
  symlinkSync(join(sourceRoot, 'vendor/deepseek-harness/packages/boot/app-boot'),
    join(dsh, 'packages/boot/app-boot'), process.platform === 'win32' ? 'junction' : 'dir')
  const yamlRoot = dirname(yamlRequire.resolve('yaml/package.json'))
  cpSync(yamlRoot, join(dsh, 'packages/settings/settings/node_modules/yaml'), { recursive: true })
  writePackage(dsh, 'packages/settings/settings', '@deepseek-ai/dsh-settings')
  for (const name of ['agent-team-profile', 'agent-team', 'tool-agent-team', 'client-ui-agent-team']) {
    writePackage(dsh, `packages/experimental/${name}`, `@deepseek-ai/dsh-experimental-${name}`, { lib: true })
  }
  writePackage(dsh, 'packages/experimental/subagent-oar', '@deepseek-ai/dsh-experimental-subagent-oar', { bundle: false, lib: true })
  writePackage(dsh, 'packages/experimental/tool-subagent-oar', '@deepseek-ai/dsh-experimental-tool-subagent-oar', { bundle: false, lib: true })
  writePackage(dsh, 'packages/experimental/tool-session-query', '@deepseek-ai/dsh-tool-session-query', { lib: true })
  writePackage(dsh, 'packages/web/web-fetch-http', '@deepseek-ai/dsh-web-fetch-http', { lib: true })
  writePackage(dsh, 'packages/compaction/compaction-basic', '@deepseek-ai/dsh-compaction-basic', { bundle: false, lib: true })
  for (const name of [
    '@deepseek-ai/cordis',
    '@deepseek-ai/dsh-attachment',
    '@deepseek-ai/dsh-credentials',
    '@deepseek-ai/dsh-host-webserver',
    '@deepseek-ai/dsh-llm',
    '@deepseek-ai/dsh-session',
    '@deepseek-ai/dsh-settings',
    '@deepseek-ai/dsh-skill',
    '@deepseek-ai/dsh-tools',
    '@deepseek-ai/dsh-web',
    '@deepseek-ai/schemastery',
  ]) {
    writePackage(dsh, join('node_modules', ...name.split('/')), name, { bundle: false })
  }

  const preset = `- id: compaction
  name: cordis:group
  group: true
  isolate:
    compaction: true
  config:
    - id: compaction-basic
      name: '@deepseek-ai/dsh-compaction-basic'

    - id: command-compact
      name: '@deepseek-ai/dsh-command-compact'
- id: delegation
  name: cordis:group
  group: true
  config:
    - id: tool-subagent-codex
      name: '@deepseek-ai/dsh-tool-subagent'
      disabled: true
      config:
        provider: codex
`
  for (const id of ['standard', 'ptc', 'minimal', 'cordis']) {
    writeFixtureFile(
      join(dsh, 'packages/bundle/web-app/presets', `${id}.patch.yml`),
      `- insert:\n    - id: preset-${id}\n      config:\n        plugins:\n` + preset.split('\n').map(line => line ? '          ' + line : '').join('\n'),
    )
  }
  for (const name of ['agent.cordis.yml', 'preset.yml', 'router-bootstrap.mjs', 'router-core.mjs']) {
    writeFixtureFile(join(root, 'vendor/dsh-router-standard/preset', name), preset)
  }

  return {
    root,
    dsh,
    home: join(root, 'dsh-home'),
    patchPath: join(root, 'dsh-home/.agent-pi-presets/product-defaults.patch.yml'),
    userPatchPath: join(root, 'dsh-home/profiles/tender/cordis.patch.yml'),
    settingsPath: join(root, 'dsh-home/settings.yaml'),
  }
}

function runInitializer(fixture, fallbackPreference, overrides = {}) {
  const env = {
    ...process.env,
    DSH_CHECKOUT: fixture.dsh,
    DSH_HOME: fixture.home,
    AGENT_PI_SKIP_UNIVER_INSTALL: '1',
    AGENT_PI_OFFICIAL_PLUGIN_ADD: '0',
    ...overrides,
  }
  delete env.AGENT_PI_SKILLS_ROOT
  delete env.DSH_BUNDLED_SKILL_DIR
  if (fallbackPreference === undefined) delete env.AGENT_PI_COMPACTION_FALLBACK
  else env.AGENT_PI_COMPACTION_FALLBACK = fallbackPreference

  const result = spawnSync(process.execPath, [join(fixture.root, 'scripts/init-tender-profile.mjs')], {
    cwd: fixture.root,
    encoding: 'utf8',
    env,
    windowsHide: true,
    timeout: 30_000,
  })
  assert.equal(result.status, 0, `initializer failed\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`)
  return result
}

function presetTexts(fixture) {
  return [
    ...['standard', 'ptc', 'cordis'].map((id) => readFileSync(join(
      fixture.home,
      '.agent-pi-presets',
      id,
      'agent.cordis.yml',
    ), 'utf8')),
    readFileSync(join(fixture.home, '.agent-presets/router-standard/agent.cordis.yml'), 'utf8'),
  ]
}

function composeWrappers(fixture) {
  const parse = parseEntryYaml
  const warnings = []
  const warn = message => warnings.push(message)
  let entries = applyEntryPatches([], parse(readFileSync(join(sourceRoot,
    'vendor/deepseek-harness/packages/bundle/base/cordis.patch.yml'), 'utf8')), warn).data
  entries = applyEntryPatches(entries, parse(readFileSync(join(sourceRoot, 'bundles/tender-host/cordis.patch.yml'), 'utf8')), warn).data
  const defaults = parse(readFileSync(fixture.patchPath, 'utf8')).filter(patch =>
    patch.id === 'fs-observation-policy' || patch.insert?.some(row => row.id === 'agent-pi-oar-codex'))
  entries = applyEntryPatches(entries, defaults, warn).data
  entries = applyEntryPatches(entries, parse(readFileSync(fixture.userPatchPath, 'utf8')), warn).data
  return { entries, warnings }
}

const wrapperIds = [
  ['goal-round-driver', 'agent-pi-goal-round-driver', '@deepseek-ai/dsh-goal-round-driver', 'dsh-tender-host/goal-round-driver'],
]

test('native session query uses the bundled backend without changing user-installed versions', t => {
  const fixture = createFixture(t)
  const name = '@deepseek-ai/dsh-session-query-sqlite'
  const profile = join(fixture.home, 'profiles/tender')
  const oldPackagePath = join(profile, 'node_modules', name, 'package.json')
  const oldPackage = JSON.stringify({ name, version: '0.2.2-rc.3', peerDependencies: { '@deepseek-ai/dsh-session': '0.2.2-rc.3' } })
  const overlay = '# user-owned settings\n- id: workspace-controller\n  config:\n    documentsDirectory: retained-documents\n'
  writeFixtureFile(oldPackagePath, oldPackage)
  writeFixtureFile(fixture.userPatchPath, overlay)
  writeFixtureFile(join(profile, 'package.json'), JSON.stringify({ dependencies: { [name]: '0.2.2-rc.3' } }))
  const backend = join(fixture.dsh, 'packages/session-query/session-query-sqlite/lib/index.js')
  writeFixtureFile(backend, 'export {}\n')

  runInitializer(fixture)

  const defaults = parseEntryYaml(readFileSync(fixture.patchPath, 'utf8'))
  const base = parseEntryYaml(readFileSync(join(sourceRoot, 'vendor/deepseek-harness/packages/bundle/base/cordis.patch.yml'), 'utf8'))
  const entries = applyEntryPatches([], [...base, ...defaults]).data
  assert.equal(entries.find(entry => entry.id === 'session-query-sqlite').disabled, true)
  const row = entries.find(entry => entry.id === 'agent-pi-session-query-sqlite')
  assert.equal(row.name, pathToFileURL(backend).href)
  assert.equal(row.disabled, undefined)
  assert.deepEqual(row.config, { path: join(fixture.home, 'session-query.sqlite'), openAt: 'first-search' })
  assert.equal(readFileSync(oldPackagePath, 'utf8'), oldPackage)
  assert.equal(readFileSync(fixture.userPatchPath, 'utf8'), overlay)
  assert.equal(JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8')).dependencies[name], '0.2.2-rc.3')
  assert.equal(existsSync(join(profile, 'compatibility.json')), false)

  writeFileSync(oldPackagePath, JSON.stringify({ name, version: '0.2.2-rc.5', peerDependencies: { '@deepseek-ai/dsh-session': 'workspace:*' } }))
  runInitializer(fixture)
  const compatibleDefaults = parseEntryYaml(readFileSync(fixture.patchPath, 'utf8'))
  const compatibleEntries = applyEntryPatches([], [...base, ...compatibleDefaults]).data
  assert.equal(compatibleEntries.find(entry => entry.id === 'session-query-sqlite').disabled, undefined)
  assert.equal(compatibleEntries.some(entry => entry.id === 'agent-pi-session-query-sqlite'), false)
})

test('incompatible AnySearch retains installation but managed defaults select official search', t => {
  const fixture = createFixture(t)
  const path = join(fixture.root, 'vendor/anysearch-dsh/package.json')
  const plugin = JSON.parse(readFileSync(path, 'utf8'))
  plugin.peerDependencies = { '@deepseek-ai/dsh-web': '<=0.1.6-alpha.2' }
  writeFileSync(path, JSON.stringify(plugin))
  runInitializer(fixture)
  const profile = join(fixture.home, 'profiles/tender')
  const manifest = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
  assert.ok(manifest.dependencies['@anysearch/anysearch-dsh'])
  assert.ok(manifest.dependencies['@deepseek-ai/dsh-tool-session-query'])
  const patch = readFileSync(join(fixture.home, '.agent-pi-presets/product-defaults.patch.yml'), 'utf8')
  assert.match(patch, /searchProvider: deepseek-official/)
  const queryPatch = parseEntryYaml(patch).find(entry => entry.id === 'session-query-sqlite')
  assert.deepEqual(queryPatch.config, { path: join(fixture.home, 'session-query.sqlite'), openAt: 'first-search' })
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).peerDependencies, plugin.peerDependencies)
  plugin.peerDependencies = { '@deepseek-ai/dsh-web': '>=0.1.7-rc.1' }
  writeFileSync(path, JSON.stringify(plugin))
  runInitializer(fixture)
  assert.match(readFileSync(join(fixture.home, '.agent-pi-presets/product-defaults.patch.yml'), 'utf8'), /searchProvider: anysearch/)
})

test('Teams uses official bundles with reversible new-session defaults and recovery preserves external dependencies', t => {
  const fixture = createFixture(t)
  const manifestPath = join(fixture.home, 'profiles/tender/package.json')
  const manifest = () => JSON.parse(readFileSync(manifestPath, 'utf8'))
  const teamBundles = ['@deepseek-ai/dsh-experimental-agent-team-profile']
  runInitializer(fixture, undefined, { AGENT_PI_AGENT_TEAMS: '0', AGENT_PI_PLUGIN_RECOVERY: '0' })
  assert.ok(teamBundles.every(name => !manifest().dsh.profile.bundles.includes(name)))
  runInitializer(fixture, undefined, { AGENT_PI_AGENT_TEAMS: '1', AGENT_PI_PLUGIN_RECOVERY: '0' })
  assert.ok(teamBundles.every(name => !manifest().dsh.profile.bundles.includes(name)))
  assert.match(readFileSync(join(fixture.home, '.agent-pi-presets/product-defaults.patch.yml'), 'utf8'), /defaultEnabled: true/)
  const profile = join(fixture.home, 'profiles/tender')
  writePackage(profile, 'node_modules/external-broken-test', 'external-broken-test', { lib: true })
  const changed = manifest()
  changed.dependencies['external-broken-test'] = '1.0.0'
  changed.dsh.profile.bundles.push('external-broken-test')
  writeFileSync(manifestPath, JSON.stringify(changed))
  runInitializer(fixture, undefined, { AGENT_PI_AGENT_TEAMS: '1', AGENT_PI_PLUGIN_RECOVERY: '1' })
  assert.equal(manifest().dependencies['external-broken-test'], '1.0.0')
  assert.ok(!manifest().dsh.profile.bundles.includes('external-broken-test'))
  assert.ok(teamBundles.every(name => !manifest().dsh.profile.bundles.includes(name)))
  runInitializer(fixture, undefined, { AGENT_PI_AGENT_TEAMS: '0', AGENT_PI_PLUGIN_RECOVERY: '0' })
  assert.ok(manifest().dsh.profile.bundles.includes('external-broken-test'))
  assert.ok(teamBundles.every(name => !manifest().dsh.profile.bundles.includes(name)))
})

test('selected installation-provided plugins survive restart without installing or enabling other plugins', t => {
  const fixture = createFixture(t)
  const manifestPath = join(fixture.home, 'profiles/tender/package.json')
  const connectors = '@deepseek-ai/dsh-client-ui-connectors'
  const readAloud = '@deepseek-ai/dsh-read-aloud-bundle'
  writeFixtureFile(manifestPath, JSON.stringify({
    dependencies: {},
    dsh: { profile: { bundles: [connectors, 'uninstalled-plugin'] } },
  }))
  runInitializer(fixture)
  const first = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.ok(first.dsh.profile.bundles.includes(connectors))
  assert.equal(first.dependencies[connectors], undefined)
  assert.ok(!first.dsh.profile.bundles.includes(readAloud))
  assert.ok(!first.dsh.profile.bundles.includes('uninstalled-plugin'))

  first.dsh.profile.bundles = first.dsh.profile.bundles.filter(name => name !== connectors)
  writeFixtureFile(manifestPath, JSON.stringify(first))
  runInitializer(fixture)
  assert.ok(!JSON.parse(readFileSync(manifestPath, 'utf8')).dsh.profile.bundles.includes(connectors))
})

test('bundled unlimited effort is installed once and respects disable and uninstall', t => {
  const fixture = createFixture(t)
  const name = 'dsh-unlimited-effort'
  const manifestPath = join(fixture.home, 'profiles/tender/package.json')
  const readManifest = () => JSON.parse(readFileSync(manifestPath, 'utf8'))
  writePackage(fixture.root, join('vendor', name), name)

  runInitializer(fixture)
  const manifest = readManifest()
  assert.match(manifest.dependencies[name], /^link:/)
  assert.ok(manifest.dsh.profile.bundles.includes(name))
  assert.equal(existsSync(join(fixture.home, 'unlimited-mode.json')), false)

  manifest.dsh.profile.bundles = manifest.dsh.profile.bundles.filter(bundle => bundle !== name)
  writeFixtureFile(manifestPath, JSON.stringify(manifest))
  runInitializer(fixture)
  assert.equal(readManifest().dependencies[name], manifest.dependencies[name])
  assert.ok(!readManifest().dsh.profile.bundles.includes(name))

  delete manifest.dependencies[name]
  writeFixtureFile(manifestPath, JSON.stringify(manifest))
  runInitializer(fixture)
  assert.equal(readManifest().dependencies[name], undefined)
  assert.ok(!readManifest().dsh.profile.bundles.includes(name))
})

test('bundled unlimited effort respects an existing user installation', t => {
  const fixture = createFixture(t)
  const name = 'dsh-unlimited-effort'
  const profile = join(fixture.home, 'profiles/tender')
  const version = '0.4.0'
  writePackage(fixture.root, join('vendor', name), name)
  writeFixtureFile(join(profile, 'node_modules', name, 'package.json'), JSON.stringify({ name, version, dsh: { bundle: {} } }))
  writeFixtureFile(join(profile, 'package.json'), JSON.stringify({ dependencies: { [name]: version }, dsh: { profile: { bundles: [name] } } }))
  runInitializer(fixture)
  const manifest = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
  assert.equal(manifest.dependencies[name], version)
  assert.ok(manifest.dsh.profile.bundles.includes(name))
  assert.equal(JSON.parse(readFileSync(join(profile, 'node_modules', name, 'package.json'), 'utf8')).version, version)
})

test('alpha.3 retains file observation and stops activating the retired standalone worktree bundle', t => {
  const fixture = createFixture(t)
  const profile = join(fixture.home, 'profiles/tender')
  const retired = '@deepseek-ai/dsh-experimental-tool-worktree'
  const manifestPath = join(profile, 'package.json')
  writePackage(profile, join('node_modules', retired), retired)
  writeFixtureFile(manifestPath, JSON.stringify({
    dependencies: { [retired]: '0.2.2-alpha.2' },
    dsh: { profile: { bundles: [retired] } },
  }))

  runInitializer(fixture)
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.equal(manifest.dependencies[retired], '0.2.2-alpha.2')
  assert.ok(!manifest.dsh.profile.bundles.includes(retired))
  const { entries, warnings } = composeWrappers(fixture)
  assert.deepEqual(warnings, [])
  assert.equal(entries.find(entry => entry.id === 'fs-observation-policy').disabled, false)

  const userPatch = '- id: fs-observation-policy\n  disabled: true\n'
  writeFixtureFile(fixture.userPatchPath, userPatch)
  runInitializer(fixture)
  assert.equal(readFileSync(fixture.userPatchPath, 'utf8'), userPatch)
  assert.equal(composeWrappers(fixture).entries.find(entry => entry.id === 'fs-observation-policy').disabled, true)
})

test('missing preference enables one complete fallback while the session model stays primary', (t) => {
  const fixture = createFixture(t)

  runInitializer(fixture)

  const patch = readFileSync(fixture.patchPath, 'utf8')
  assert.doesNotMatch(patch, /^- id: compaction-basic$/m)
  for (const preset of presetTexts(fixture)) {
    assert.match(
      preset,
      /name: ['"]?dsh-agent-pi-compaction['"]?\r?\n      config:/,
    )
    assert.equal((preset.match(/thresholdRatio: 0\.72/g) ?? []).length, 1)
    assert.equal((preset.match(/summarizationFallbacks:/g) ?? []).length, 1)
    assert.match(preset, /provider: deepseek-official/)
    assert.match(preset, /model: deepseek-flash/)
    assert.match(preset, /maxTokens: 32768/)
    assert.doesNotMatch(preset, /summarizationProvider|summarizationModel/)
  }
})

test('Agent Pi copies retire legacy Codex rows without mutating DSH presets', (t) => {
  const fixture = createFixture(t)

  runInitializer(fixture)

  for (const id of ['standard', 'ptc', 'cordis']) {
    const official = readFileSync(join(
      fixture.dsh,
      'packages/bundle/web-app/presets',
      `${id}.patch.yml`,
    ), 'utf8')
    const product = readFileSync(join(
      fixture.home,
      '.agent-pi-presets',
      id,
      'agent.cordis.yml',
    ), 'utf8')
    assert.match(official, /tool-subagent-codex[\s\S]*?disabled: true/)
    assert.doesNotMatch(product, /tool-subagent-codex|dsh-tender-host\/codex-/)
    assert.match(product, /name: ['"]?dsh-agent-pi-compaction['"]?/)
  }
})

test('official OAR is the single external delegation tool with explicit safe native permissions', async t => {
  const fixture = createFixture(t)
  runInitializer(fixture)
  const manifest = JSON.parse(readFileSync(join(fixture.home, 'profiles/tender/package.json'), 'utf8'))
  for (const suffix of ['subagent-oar', 'tool-subagent-oar']) {
    assert.ok(manifest.dependencies[`@deepseek-ai/dsh-experimental-${suffix}`])
  }
  assert.ok(!manifest.dsh.profile.bundles.includes('@deepseek-ai/dsh-subagent-codex'))
  const { entries, warnings } = composeWrappers(fixture)
  assert.deepEqual(warnings, [])
  const codex = entries.find(row => row.id === 'agent-pi-oar-codex')
  const claude = entries.find(row => row.id === 'agent-pi-oar-claude')
  const tool = entries.find(row => row.id === 'agent-pi-tool-subagent-oar')
  assert.equal(codex.name, '@deepseek-ai/dsh-experimental-subagent-oar')
  assert.deepEqual(codex.config, { runtime: 'codex', providerName: 'oar-codex', timeoutMs: 600000,
    launchArgs: ['-c', 'sandbox_mode="workspace-write"'] })
  assert.deepEqual(claude.config, { runtime: 'claude', providerName: 'oar-claude', timeoutMs: 600000,
    launchArgs: ['--permission-mode', 'dontAsk', '--permission-prompts', 'none'] })
  assert.deepEqual(tool.config, { providers: { codex: 'oar-codex', claude: 'oar-claude' } })
  assert.equal(entries.filter(row => row.name === '@deepseek-ai/dsh-experimental-tool-subagent-oar').length, 1)
  const requireTools = createRequire(new URL('../vendor/deepseek-harness/packages/core/tools/package.json', import.meta.url))
  const { Context } = await import(pathToFileURL(requireTools.resolve('@deepseek-ai/cordis')).href)
  const { createScope } = await import('../vendor/deepseek-harness/packages/core/scope/lib/index.js')
  const { default: SessionProjections } = await import('../vendor/deepseek-harness/packages/session/session-projection/lib/index.js')
  const { default: Tools } = await import('../vendor/deepseek-harness/packages/core/tools/lib/index.js')
  const nativeRegistry = await import('../vendor/deepseek-harness/packages/core/tool-registry-native/lib/index.js')
  const { default: SystemPrompt } = await import('../vendor/deepseek-harness/packages/core/system-prompt/lib/index.js')
  const externalTool = await import('../vendor/deepseek-harness/packages/experimental/tool-subagent-oar/lib/index.js')
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  const { default: SessionData } = await import('../vendor/deepseek-harness/packages/session/session-data-persisted/lib/index.js')
  await ctx.plugin(SessionData)
  await ctx.plugin(SessionProjections)
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(Tools)
  await ctx.plugin(nativeRegistry)
  const mainAgent = { id: 'session-offline-oar-main' }
  let scope
  await ctx.plugin(Object.assign(inner => { scope = createScope(inner, mainAgent) }, { inject: ['tools', 'systemPrompt'] }))
  const starts = []
  externalTool.apply({ tools: ctx.tools, subagents: {
    getProvider: () => ({ inheritsParentContext: false }),
    startActivation: async request => { starts.push(request); return { name: 'offline-oar-child' } },
  } }, tool.config)
  const { tools } = await ctx.systemPrompt.assemble({ scope: mainAgent })
  const schema = tools.find(row => row.name === 'subagent_oar')
  assert.deepEqual(schema.parameters.properties.runtime.enum, ['codex', 'claude'])
  assert.deepEqual(schema.parameters.required, ['runtime', 'description', 'prompt'])
  assert.equal(tools.filter(row => row.name === 'subagent_oar').length, 1)
  // This simulates model-emitted arguments; no model, CLI or authentication runs.
  const selection = { runtime: 'codex', description: 'Review fixture', prompt: 'Inspect only neutral fixture data.' }
  const signal = new AbortController().signal
  const result = await scope.ctx.tools.get('subagent_oar', mainAgent).execute(selection, { agent: mainAgent, signal })
  assert.deepEqual(result, { kind: 'activation', name: 'offline-oar-child' })
  assert.equal(starts[0].provider, 'oar-codex')
  assert.equal(starts[0].parent, mainAgent)
  assert.deepEqual(starts[0].prompt, [{ type: 'text', text: selection.prompt }])
  assert.equal(starts[0].delivery, 'parent')
})

test('saved product Codex overrides retire while unrelated user preferences and installed dependencies remain', t => {
  const fixture = createFixture(t)
  const legacySource = `- id: tool-subagent-codex
  name: dsh-tender-host/codex-tool
- id: user-read
  name: user-read-plugin
`
  const legacyPresetPath = join(fixture.home, '.agent-presets/legacy-offline/agent.cordis.yml')
  writeFixtureFile(legacyPresetPath, legacySource)
  writeFixtureFile(fixture.userPatchPath, `# retained user preferences
- id: subagent-codex
  config:
    permissionMode: approve-for-me
- insert:
    - id: agent-pi-subagent-codex
      name: dsh-tender-host/codex-provider
      config:
        model: retired-model
- id: custom-plugin
  config:
    keep: exactly
`)
  const profile = join(fixture.home, 'profiles/tender')
  writePackage(profile, 'node_modules/@deepseek-ai/dsh-subagent-codex', '@deepseek-ai/dsh-subagent-codex')
  writeFixtureFile(join(profile, 'package.json'), JSON.stringify({ dependencies: {
    '@deepseek-ai/dsh-subagent-codex': '0.2.2-alpha.2',
  }, dsh: { profile: { bundles: ['@deepseek-ai/dsh-subagent-codex'] } } }))
  runInitializer(fixture)
  const first = readFileSync(fixture.userPatchPath, 'utf8')
  assert.doesNotMatch(first, /subagent-codex|retired-model/)
  assert.deepEqual(loadYaml(first), [{ id: 'custom-plugin', config: { keep: 'exactly' } }])
  const manifest = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
  assert.equal(manifest.dependencies['@deepseek-ai/dsh-subagent-codex'], '0.2.2-alpha.2')
  assert.ok(!manifest.dsh.profile.bundles.includes('@deepseek-ai/dsh-subagent-codex'))
  assert.equal(readFileSync(legacyPresetPath, 'utf8'), legacySource)
  const compiled = readFileSync(join(fixture.home, '.agent-pi-presets/cordis.patch.yml'), 'utf8')
  assert.doesNotMatch(compiled, /dsh-tender-host\/codex-|tool-subagent-codex/)
  assert.match(compiled, /user-read-plugin/)
  runInitializer(fixture)
  assert.equal(readFileSync(fixture.userPatchPath, 'utf8'), first)
})

test('alpha.1 managed overlay reuses the built-in web fetch provider id', (t) => {
  const fixture = createFixture(t)

  runInitializer(fixture)

  const patch = readFileSync(fixture.patchPath, 'utf8')
  assert.doesNotMatch(patch, /- insert:\r?\n[\s\S]*?- id: web-fetch-http/)
  assert.match(patch, /- id: web\r?\n  config:\r?\n[\s\S]*?fetchProvider: http/)
})

test('mainline keeps Office on demand when a previous local adapter exists in the checkout', t => {
  const fixture = createFixture(t)
  writeFileSync(join(fixture.root, 'package.json'), JSON.stringify({ agentPiProduct: { edition: 'mainline' } }))
  const bundled = join(fixture.root, 'vendor/dsh-univer-office')
  mkdirSync(bundled, { recursive: true })
  writeFileSync(join(bundled, 'package.json'), JSON.stringify({ name: 'dsh-univer-office', version: '0.6.2' }))
  runInitializer(fixture)
  const profile = JSON.parse(readFileSync(join(fixture.home, 'profiles/tender/package.json'), 'utf8'))
  assert.equal(profile.dependencies['dsh-univer-office'], undefined)
  assert.ok(!profile.dsh.profile.bundles.includes('dsh-univer-office'))
})

test('managed overlay omits the Univer target when Office is not active', (t) => {
  const fixture = createFixture(t)

  runInitializer(fixture)

  const patch = readFileSync(fixture.patchPath, 'utf8')
  assert.doesNotMatch(patch, /^- id: univer$/m)
})

test('managed overlay disables telemetry for an active native Univer 0.2.13 without changing its client bytes', (t) => {
  const fixture = createFixture(t)
  const newline = String.fromCharCode(10)
  const bundled = join(fixture.root, 'vendor/dsh-univer-office')
  const client = [
    'function CombinedSnapshotPreviewCard(props) {',
    '  const timeline = props.useSession((snapshot) => snapshot.chat.timeline);',
    '}',
    'function SplitSnapshotPreviewCard(props) {',
    '  const timeline = props.useChat((snapshot) => snapshot.timeline);',
    '}',
    'function registerConversationDefinition(ctx, definition) {',
    '  const uiConversation = ctx.get("uiConversation");',
    '  if (uiConversation !== void 0) {',
    '    registerDefinition(uiConversation.events, definition);',
    '    return "split";',
    '  }',
    '  const conversationEvents = ctx.get("conversationEvents");',
    '  if (conversationEvents === void 0) {',
    '    throw new Error("dsh-univer-office: active conversation service exposes no event registry");',
    '  }',
    '  registerDefinition(conversationEvents, definition);',
    '  return "combined";',
    '}',
    'var inject = ["slots", "locale", "conversation"];',
    'const PreviewCard = conversationApi === "split" ? SplitSnapshotPreviewCard : CombinedSnapshotPreviewCard;',
    '',
  ].join(newline)
  writeFixtureFile(join(bundled, 'package.json'), JSON.stringify({
    name: 'dsh-univer-office',
    version: '0.2.13',
    dsh: { bundle: {} },
    peerDependencies: Object.fromEntries(univerPeerNames.map((name) => [name, '*'])),
  }) + newline)
  writeFixtureFile(join(bundled, 'lib/index.js'), 'export {}' + newline)
  writeFixtureFile(join(bundled, 'lib/client.js'), client)

  runInitializer(fixture)

  const patch = readFileSync(fixture.patchPath, 'utf8')
  assert.equal((patch.match(/^- id: univer$/gm) ?? []).length, 1)
  assert.match(patch, /- id: univer\r?\n  config:\r?\n    telemetry: false/)
  assert.equal(readFileSync(join(bundled, 'lib/client.js'), 'utf8'), client)
  for (const name of univerPeerNames) {
    assert.equal(
      existsSync(join(bundled, 'node_modules', ...name.split('/'), 'package.json')),
      true,
      `missing wired Univer peer ${name}`,
    )
  }
})

test('preference value 0 disables only cross-provider fallback and keeps 72 percent automatic compaction', (t) => {
  const fixture = createFixture(t)

  runInitializer(fixture, '0')

  const patch = readFileSync(fixture.patchPath, 'utf8')
  assert.doesNotMatch(patch, /summarizationFallbacks:/)
  assert.doesNotMatch(patch, /^- id: compaction-basic$/m)
  for (const preset of presetTexts(fixture)) {
    assert.equal((preset.match(/thresholdRatio: 0\.72/g) ?? []).length, 1)
    assert.doesNotMatch(preset, /summarizationFallbacks:/)
  }
})

test('repeated initialization is byte-stable and does not duplicate compaction configuration', (t) => {
  const fixture = createFixture(t)
  runInitializer(fixture)
  const firstPatch = readFileSync(fixture.patchPath, 'utf8')
  const firstPreset = readFileSync(join(
    fixture.home,
    '.agent-pi-presets/standard/agent.cordis.yml',
  ), 'utf8')

  runInitializer(fixture)
  const secondPatch = readFileSync(fixture.patchPath, 'utf8')
  const secondPreset = readFileSync(join(
    fixture.home,
    '.agent-pi-presets/standard/agent.cordis.yml',
  ), 'utf8')

  assert.equal(secondPatch, firstPatch)
  assert.equal(secondPreset, firstPreset)
  assert.equal((secondPreset.match(/thresholdRatio: 0\.72/g) ?? []).length, 1)
  assert.equal((secondPreset.match(/summarizationFallbacks:/g) ?? []).length, 1)
})


test('legacy code preset default migrates to standard while valid defaults remain untouched', (t) => {
  const fixture = createFixture(t)
  writeFixtureFile(fixture.settingsPath, 'agent-presets:\n  default: code\nlocale:\n  preference: zh\n')
  runInitializer(fixture)
  const migrated = readFileSync(fixture.settingsPath, 'utf8')
  assert.match(migrated, /agent-preset-registry:\r?\n  selectedDefault: standard/)
  assert.match(migrated, /locale:\r?\n  preference: zh/)
  assert.doesNotMatch(migrated, /default: code/)

  writeFixtureFile(fixture.settingsPath, 'agent-presets:\n  default: router-standard\n')
  runInitializer(fixture)
  const preserved = readFileSync(fixture.settingsPath, 'utf8')
  assert.match(preserved, /agent-preset-registry:\r?\n  selectedDefault: router-standard/)
  assert.doesNotMatch(preserved, /default: standard/)
})

test('initializer migrates a persisted legacy code session before DSH resumes it', (t) => {
  const fixture = createFixture(t)
  const path = join(fixture.home, 'sessions/project/session-legacy-code/session.jsonl')
  const event = `${JSON.stringify({
    type: 'user/message', seq: 0, time: 2, data: { content: 'preserve this event' },
  })}\n`
  writeFixtureFile(path, `${JSON.stringify({
    type: 'session',
    version: 0,
    id: 'session-legacy-code',
    createdAt: 1,
    cwd: fixture.root,
    delegationDepth: 0,
    agentPreset: 'code',
  })}\n${event}`)

  runInitializer(fixture)

  const lines = readFileSync(path, 'utf8').split('\n')
  assert.equal(JSON.parse(lines[0]).agentPreset, 'standard')
  assert.equal(`${lines[1]}\n`, event)
})
test('unrelated user provider and model settings remain byte-for-byte unchanged', (t) => {
  const fixture = createFixture(t)
  const settings = `agent-default-model:
  provider: custom-provider
  model: custom-model
custom-provider:
  apiKey: keep-secret-reference
  models:
    - id: custom-model
      contextWindow: 777777
      maxTokens: 12345
`
  writeFixtureFile(fixture.settingsPath, settings)

  runInitializer(fixture)

  assert.equal(readFileSync(fixture.settingsPath, 'utf8'), settings)
})

test('an unmarked custom overlay is preserved byte-for-byte', (t) => {
  const fixture = createFixture(t)
  const customPatch = `# user-owned overlay
- id: custom-plugin
  config:
    keep: exactly
`
  writeFixtureFile(fixture.userPatchPath, customPatch)

  runInitializer(fixture)

  assert.equal(readFileSync(fixture.userPatchPath, 'utf8'), customPatch)
})

test('alpha.2 relocates session history without resetting user plugin enablement', (t) => {
  const fixture = createFixture(t)
  const customPatch = `# user-owned enablement
- id: task-session-history
  disabled: true
- id: agent-pi-engineering-cad
  disabled: true
- id: agent-pi-engineering-pdf
  disabled: false
`
  writeFixtureFile(fixture.userPatchPath, customPatch)

  runInitializer(fixture)
  runInitializer(fixture)

  const manifest = JSON.parse(readFileSync(join(fixture.home, 'profiles/tender/package.json'), 'utf8'))
  assert.equal(manifest.dependencies['@deepseek-ai/dsh-tool-session-query'],
    `link:${join(fixture.dsh, 'packages/experimental/tool-session-query').replaceAll('\\', '/')}`)
  assert.equal(existsSync(join(fixture.dsh, 'packages/session-query/tool-session-query')), false)
  assert.equal(readFileSync(fixture.userPatchPath, 'utf8'), customPatch)
})

test('alpha.2 wrapper migration preserves old enabled, disabled and implicit states through real composition', async t => {
  for (const [oldId, newId, previousName, wrapperName] of wrapperIds) {
    for (const disabled of [true, false, undefined]) await t.test(`${oldId}: ${disabled}`, t => {
      const fixture = createFixture(t)
      const name = disabled === false ? previousName : disabled === undefined ? wrapperName : undefined
      const overlay = `# retained wrapper preference
- id: ${oldId}
${name ? `  name: ${JSON.stringify(name)}\n` : ''}${disabled === undefined ? '' : `  disabled: ${disabled}\n`}  config:
    retained: user-value
`
      writeFixtureFile(fixture.userPatchPath, overlay)
      runInitializer(fixture)
      const migrated = readFileSync(fixture.userPatchPath, 'utf8')
      const [row] = loadYaml(migrated)
      assert.equal(row.id, newId)
      assert.equal(row.disabled, disabled)
      assert.deepEqual(row.config, { retained: 'user-value' })
      assert.equal(row.name, name === undefined ? undefined : wrapperName)
      assert.match(migrated, /# retained wrapper preference/)
      const { entries, warnings } = composeWrappers(fixture)
      assert.deepEqual(warnings, [])
      assert.equal(entries.find(entry => entry.id === oldId).disabled, true)
      assert.equal(entries.find(entry => entry.id === newId).disabled, disabled)
      runInitializer(fixture)
      assert.equal(readFileSync(fixture.userPatchPath, 'utf8'), migrated)
    })
  }
})

test('existing product wrapper preferences win while the old native instance stays disabled', async t => {
  for (const [oldId, newId, _previousName, wrapperName] of wrapperIds) {
    for (const disabled of [true, false]) await t.test(`${newId}: ${disabled}`, t => {
      const fixture = createFixture(t)
      const preferred = { id: newId, name: wrapperName, disabled, config: { retained: 'new-value' } }
      writeFixtureFile(fixture.userPatchPath, `# legacy preference remains recorded
- id: ${oldId}
  name: ${wrapperName}
  disabled: false
  config:
    retained: old-value
# explicit product preference wins
- id: ${newId}
  name: ${wrapperName}
  disabled: ${disabled}
  config:
    retained: new-value
`)
      runInitializer(fixture)
      const migrated = readFileSync(fixture.userPatchPath, 'utf8')
      const [oldRow, newRow] = loadYaml(migrated)
      assert.equal(oldRow.disabled, true)
      assert.deepEqual(oldRow.config, { retained: 'old-value' })
      assert.deepEqual(newRow, preferred)
      assert.match(migrated, /# legacy preference remains recorded/)
      assert.match(migrated, /# explicit product preference wins/)
      const { entries, warnings } = composeWrappers(fixture)
      assert.deepEqual(warnings, [])
      assert.equal(entries.find(entry => entry.id === oldId).disabled, true)
      assert.equal(entries.find(entry => entry.id === newId).disabled, disabled)
      runInitializer(fixture)
      assert.equal(readFileSync(fixture.userPatchPath, 'utf8'), migrated)
    })
  }
})

test('unknown wrapper assertion names remain untouched and cannot reactivate native instances', t => {
  const fixture = createFixture(t)
  const overlay = wrapperIds.map(([id]) => `- id: ${id}\n  name: unknown/custom-wrapper\n  disabled: false\n`).join('')
  writeFixtureFile(fixture.userPatchPath, overlay)
  runInitializer(fixture)
  assert.equal(readFileSync(fixture.userPatchPath, 'utf8'), overlay)
  const { entries, warnings } = composeWrappers(fixture)
  assert.equal(warnings.length, wrapperIds.length)
  assert.ok(warnings.every(message => message.includes('name mismatch')))
  for (const [oldId, newId] of wrapperIds) {
    assert.equal(entries.find(entry => entry.id === oldId).disabled, true)
    assert.notEqual(entries.find(entry => entry.id === newId).disabled, true)
  }
})

test('alpha.1 preserves dsh-im installation but does not activate the incompatible bundle', (t) => {
  const fixture = createFixture(t)
  const profileDir = join(fixture.home, 'profiles/tender')
  writePackage(profileDir, 'node_modules/@xmanrui/dsh-im', '@xmanrui/dsh-im')
  writeFixtureFile(join(profileDir, 'package.json'), `${JSON.stringify({
    name: 'dsh-profile-tender',
    private: true,
    dependencies: { '@xmanrui/dsh-im': '^3.2.0' },
    dsh: { profile: { bundles: ['@xmanrui/dsh-im'] } },
  }, null, 2)}\n`)

  runInitializer(fixture)

  const manifest = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
  assert.equal(manifest.dependencies['@xmanrui/dsh-im'], '^3.2.0')
  assert.doesNotMatch(JSON.stringify(manifest.dsh.profile.bundles), /@xmanrui\/dsh-im/)
})

test('public runtime preserves a user-installed Univer package instead of replacing it from vendor', (t) => {
  const fixture = createFixture(t)
  const newline = String.fromCharCode(10)
  const bundled = join(fixture.root, 'vendor/dsh-univer-office')
  writeFixtureFile(join(bundled, 'package.json'), JSON.stringify({
    name: 'dsh-univer-office',
    version: '0.2.9',
    dsh: { bundle: {} },
  }) + newline)
  writeFixtureFile(join(bundled, 'lib/index.js'), 'export {}' + newline)
  writeFixtureFile(
    join(bundled, 'lib/client.js'),
    'var inject = ["slots", "locale", "uiConversation"];' + newline
    + 'ctx.uiConversation.events.register(univerTurnDefinition);' + newline
    + 'const chat = props.useConversation((snapshot) => snapshot.views.get("chat"));' + newline
    + 'for (const turn of chat.timeline.turns.values()) {}' + newline,
  )

  const profileDir = join(fixture.home, 'profiles/tender')
  const installed = join(profileDir, 'node_modules/dsh-univer-office')
  writeFixtureFile(join(installed, 'package.json'), JSON.stringify({
    name: 'dsh-univer-office',
    version: '0.2.10',
    dsh: { bundle: {} },
  }) + newline)
  writeFixtureFile(join(installed, 'lib/index.js'), 'export {}' + newline)
  writeFixtureFile(
    join(installed, 'lib/client.js'),
    'var inject = ["slots", "locale", "conversationEvents"];' + newline
    + 'ctx.conversationEvents.register(univerTurnDefinition);' + newline
    + 'function turnFilesOfSession(session, cwd) {' + newline
    + '      if (session === void 0) return [];' + newline
    + '      for (const turn of session.chat.timeline.turns.values()) {}' + newline
    + 'const session = props.useSession((snapshot) => snapshot);' + newline
    + 'const latestTurns = React4.useMemo(() => latestWorktreeTurns(session), [session]);' + newline
    + 'function latestWorktreeTurns(session) {' + newline
    + '      const latest = /* @__PURE__ */ new Map();' + newline
    + '      for (const [turnNumber, turn] of session.chat.timeline.turns) {}' + newline
    + 'const cwd = props.useSessions((state) => state.byId[props.sessionId]?.cwd);' + newline
    + '      const turnFiles = React6.useMemo(() => turnFilesOfSession(props.session, cwd), [props.session, cwd]);' + newline,
  )
  writeFixtureFile(join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-tender',
    private: true,
    dependencies: { 'dsh-univer-office': '^0.2.10' },
    dsh: { profile: { bundles: ['dsh-univer-office'] } },
  }, null, 2) + newline)

  runInitializer(fixture)

  const manifest = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
  const client = readFileSync(join(profileDir, 'node_modules/dsh-univer-office/lib/client.js'), 'utf8')
  assert.equal(manifest.dependencies['dsh-univer-office'], '^0.2.10')
  assert.ok(manifest.dsh.profile.bundles.includes('dsh-univer-office'))
  assert.ok(client.includes('ctx.uiConversation.events.register(univerTurnDefinition)'))
  assert.ok(client.includes('props.useConversation((snapshot) => snapshot.views.get("chat"))'))
  assert.ok(!client.includes('conversationEvents'))
  assert.ok(!client.includes('session.chat.timeline'))
})
