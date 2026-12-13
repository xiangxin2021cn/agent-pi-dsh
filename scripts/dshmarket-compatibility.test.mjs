import assert from 'node:assert/strict'
import { linkSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

import {
  inspectKnownPluginCompatibility,
  prepareKnownPluginCompatibility,
  reconcileKnownPluginCompatibility,
  TEAM_COMPONENTS,
} from '../vendor/dshmarket/compatibility.js'
import { verifyActivation, hostPeerGate } from '../vendor/dshmarket/lib/verify.js'
import { hotMount, mountClientOnlyDeps } from '../vendor/dshmarket/lib/hot.js'
import { mountMarketRoutes } from '../vendor/dshmarket/lib/routes.js'

test('all market locales retain the managed-component status and the full upstream dictionary', async () => {
  const { zh, en, ja } = await import('../vendor/dshmarket/src/client/locales.ts')
  for (const dictionary of [en, ja]) {
    assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(zh).sort())
    assert.ok(dictionary.statePreset)
  }
})

test('direct and deferred market mutations reject managed components without running commands or changing the profile', async t => {
  const { profile } = profileFixture(t, { bundles: [] })
  const before = readFileSync(join(profile, 'package.json'), 'utf8')
  const routes = new Map()
  let commands = 0
  const stop = mountMarketRoutes({
    webServer: { register(route) { routes.set(route.path, route.handler); return () => routes.delete(route.path) } },
    loader: { entries: () => [] },
    plugin: () => ({ await: async () => undefined, dispose: async () => undefined }),
  }, { profile: 'isolated', profileDirectory: profile }, {
    runPlugin() { commands++; throw new Error('managed component reached a package command') },
    probePnpm() { commands++; throw new Error('managed component reached a package probe') },
    provisionPnpm() { commands++; throw new Error('managed component reached package provisioning') },
    cancelActive() { commands++; throw new Error('managed component reached package cancellation') },
  })
  t.after(stop)
  const owner = new AbortController()
  let revokedStatus
  await routes.get('/dsh-market/update')({
    method: 'POST', url: '/dsh-market/update', headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' },
    socket: { remoteAddress: '127.0.0.1' },
    async *[Symbol.asyncIterator]() { yield Buffer.from('{"name":"example-plugin"}'); owner.abort() },
  }, { writeHead(status) { revokedStatus = status }, end() {} }, { principal: { kind: 'owner' }, signal: owner.signal })
  assert.equal(revokedStatus, 401, 'revoking the peer while reading a body must stop the mutation')
  assert.equal(commands, 0)
  for (const name of [...TEAM_COMPONENTS, 'dsh-agent-pi-compaction']) {
    for (const path of ['/dsh-market/update', '/dsh-market/uninstall']) {
      for (const busyPolicy of [undefined, 'drain']) {
        let status, body
        const request = {
          method: 'POST', url: path,
          headers: { host: '127.0.0.1:3080', origin: 'http://127.0.0.1:3080' },
          socket: { remoteAddress: '127.0.0.1' },
          async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ name, busyPolicy })) },
        }
        await routes.get(path)(request, {
          writeHead(value) { status = value }, end(value) { body = JSON.parse(value) },
        })
        assert.equal(status, 400, `${name} ${path} ${busyPolicy} ${body?.error}`)
        assert.match(body.error, /内置|built-in/)
        assert.equal(commands, 0)
        assert.equal(readFileSync(join(profile, 'package.json'), 'utf8'), before)
      }
    }
  }
})

test('official Team components report managed/off, configured, live and missing artifacts accurately', async (t) => {
  const { profile } = profileFixture(t)
  const prefix = '@deepseek-ai/dsh-experimental-'
  for (const name of TEAM_COMPONENTS) {
    const dir = join(profile, 'node_modules', name)
    const carrier = name.endsWith('-profile')
    const client = name.endsWith('client-ui-agent-team')
    write(join(dir, 'package.json'), JSON.stringify({ name, main: 'lib/index.js',
      ...(carrier ? { dsh: { bundle: { patch: './cordis.patch.yml' } } } : client ? { dsh: { client: { platform: 'web' } } } : {}) }))
    write(join(dir, 'lib/index.js'), 'export {}')
    if (carrier) write(join(dir, 'cordis.patch.yml'), '- insert: []')
    if (client) write(join(dir, 'lib/client.js'), 'export {}')
  }
  const manifest = { dependencies: Object.fromEntries(TEAM_COMPONENTS.map(name => [name, '*'])), dsh: { profile: { bundles: [] } } }
  write(join(profile, 'package.json'), JSON.stringify(manifest))
  for (const name of TEAM_COMPONENTS) {
    const result = verifyActivation('tender', name, new Set(), profile)
    assert.equal(result.state, 'preset', name)
    assert.match(result.reasons[0], /团队协作尚未开启/)
    assert.match(result.reasons[0], /设置/)
  }
  const host = { plugin() { throw new Error('The market must never independently mount Team components') } }
  assert.deepEqual(await mountClientOnlyDeps(host, profile), [])
  for (const name of TEAM_COMPONENTS) assert.equal((await hotMount(host, profile, name)).ok, false)
  manifest.dsh.profile.bundles = [`${prefix}agent-team-profile`, `${prefix}agent-team-web-profile`]
  write(join(profile, 'package.json'), JSON.stringify(manifest))
  const live = new Set([`${prefix}agent-team`, `${prefix}tool-agent-team`, `${prefix}client-ui-agent-team`])
  for (const name of TEAM_COMPONENTS) {
    assert.equal(verifyActivation('tender', name, new Set(), profile).state, 'restart', name)
    assert.equal(verifyActivation('tender', name, live, profile).state, 'live', name)
  }
  rmSync(join(profile, 'node_modules', `${prefix}agent-team-profile`, 'cordis.patch.yml'))
  assert.equal(verifyActivation('tender', `${prefix}agent-team-profile`, live, profile).state, 'broken')
  rmSync(join(profile, 'node_modules', `${prefix}client-ui-agent-team`, 'lib/client.js'))
  assert.equal(verifyActivation('tender', `${prefix}client-ui-agent-team`, live, profile).state, 'broken')
  rmSync(join(profile, 'node_modules', `${prefix}tool-agent-team`, 'lib/index.js'))
  assert.equal(verifyActivation('tender', `${prefix}tool-agent-team`, live, profile).state, 'broken')
})

test('built-in compaction is a preset module, but a missing entry still fails validation', (t) => {
  const { profile } = profileFixture(t)
  const name = 'dsh-agent-pi-compaction'
  const dir = join(profile, 'node_modules', name)
  write(join(dir, 'package.json'), JSON.stringify({ name, version: '3.6.6', main: 'index.js', dsh: { agentPi: { presetModule: true } } }))
  assert.equal(verifyActivation('tender', name, new Set(), profile).state, 'broken')
  write(join(dir, 'index.js'), 'export {}')
  const pending = verifyActivation('tender', name, new Set(), profile)
  assert.equal(pending.state, 'preset')
  assert.match(pending.reasons[0], /由对话预设加载/)
  const live = verifyActivation('tender', name, new Set([name]), profile)
  assert.equal(live.state, 'live')
  assert.equal(live.bundle, false)
})

test('a bundle rejected by the DSH peer gate never promises that restarting will activate it', t => {
  const { profile } = profileFixture(t, { bundles: ['@anysearch/anysearch-dsh'] })
  const name = '@anysearch/anysearch-dsh'
  const plugin = join(profile, 'node_modules', name)
  const manifest = {
    name, version: '0.1.6', main: 'lib/index.js',
    dsh: { bundle: { patch: './cordis.patch.yml' } },
    peerDependencies: { '@deepseek-ai/dsh-web': '^0.1.6-alpha.2' },
  }
  write(join(plugin, 'package.json'), JSON.stringify(manifest))
  write(join(plugin, 'lib/index.js'), 'export {}')
  write(join(plugin, 'cordis.patch.yml'), '- insert: []')
  const facts = { runtimeVersion: '0.2.1-alpha.1', exemptions: {} }
  assert.equal(verifyActivation('tender', name, new Set(), profile, false, facts).state, 'incompatible')
  assert.equal(hostPeerGate(profile, name, facts).hostTooOld, false)
  assert.match(verifyActivation('tender', name, new Set(), profile, false, facts).reasons[0], /a restart will not activate it/)
  assert.equal(verifyActivation('tender', name, new Set([name]), profile, false, facts).state, 'live')
  assert.equal(hostPeerGate(profile, name, { ...facts, exemptions: { [`${name}@0.1.6`]: ['0.2.1-alpha.1'] } }), null)
  assert.notEqual(hostPeerGate(profile, name, { ...facts, exemptions: { [`${name}@0.1.5`]: ['0.2.1-alpha.1'] } }), null)
  manifest.peerDependencies['@deepseek-ai/dsh-web'] += ' || 0.2.1-alpha.1'
  write(join(plugin, 'package.json'), JSON.stringify(manifest))
  assert.equal(verifyActivation('tender', name, new Set(), profile, false, facts).state, 'restart')
})

function write(path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function profileFixture(t, { version = '4.0.0', source, bundles = ['@xmanrui/dsh-im'] } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'agent-pi-dshmarket-compat-'))
  t.after(() => rmSync(profile, { recursive: true, force: true }))
  const plugin = join(profile, 'node_modules/@xmanrui/dsh-im')
  write(join(plugin, 'package.json'), `${JSON.stringify({
    name: '@xmanrui/dsh-im',
    version,
    main: './lib/index.js',
    dsh: { bundle: { patch: './cordis.patch.yml' }, client: { platform: 'web' } },
  })}\n`)
  write(join(plugin, 'cordis.patch.yml'), "- insert:\n    - id: xmanrui-dsh-im\n      name: '@xmanrui/dsh-im'\n")
  write(join(plugin, 'lib/index.js'), source ?? 'const modern=typeof f?.typertGateway?.stream=="function";\n')
  write(join(profile, 'package.json'), `${JSON.stringify({
    dependencies: { '@xmanrui/dsh-im': `^${version}` },
    dsh: { profile: { bundles } },
  })}\n`)
  return { profile, plugin }
}

test('dsh-im v4 compatibility preparation switches capability detection to ctx.get', (t) => {
  const { profile, plugin } = profileFixture(t)
  const storeEntry = join(profile, 'pnpm-store-dsh-im-index.js')
  linkSync(join(plugin, 'lib/index.js'), storeEntry)
  const before = inspectKnownPluginCompatibility(profile, '@xmanrui/dsh-im')
  assert.equal(before.status, 'repairable')

  const prepared = prepareKnownPluginCompatibility(profile, '@xmanrui/dsh-im')
  assert.equal(prepared.status, 'compatible')
  assert.equal(prepared.changed, true)
  const runtime = readFileSync(join(plugin, 'lib/index.js'), 'utf8')
  assert.match(runtime, /get\?\.\(["']typertGateway["']\)/)
  assert.doesNotMatch(runtime, /typeof [A-Za-z_$][\w$]*\?\.typertGateway\?\.stream/)
  assert.match(readFileSync(storeEntry, 'utf8'), /typeof f\?\.typertGateway\?\.stream/)
  assert.notEqual(readFileSync(storeEntry, 'utf8'), runtime)

  const again = prepareKnownPluginCompatibility(profile, '@xmanrui/dsh-im')
  assert.equal(again.status, 'compatible')
  assert.equal(again.changed, false)
})

test('prepared v4 selects Typert session/workspace services instead of apiProxy', async (t) => {
  const { profile, plugin } = profileFixture(t, {
    source: `export async function apply(ctx) {
  const modern = typeof ctx?.typertGateway?.stream == "function"
  await ctx.inject(modern ? ["sessionController", "workspaceController"] : ["apiProxy"], () => {})
}\n`,
  })
  const prepared = prepareKnownPluginCompatibility(profile, '@xmanrui/dsh-im')
  assert.equal(prepared.status, 'compatible')
  const runtimePath = join(plugin, 'lib/index.js')
  const runtime = await import(`${pathToFileURL(runtimePath).href}?compat=${Date.now()}`)
  const calls = []
  const gateway = { stream() {} }
  await runtime.apply({
    get(name) { return name === 'typertGateway' ? gateway : undefined },
    inject(dependencies) { calls.push(dependencies) },
  })
  assert.deepEqual(calls, [['sessionController', 'workspaceController']])
})

test('compatibility reconciliation adds v4 to bundles and removes incompatible v3', (t) => {
  const v4 = profileFixture(t, { bundles: [] })
  const v4Result = reconcileKnownPluginCompatibility(v4.profile, '@xmanrui/dsh-im')
  assert.equal(v4Result.status, 'compatible')
  const v4Manifest = JSON.parse(readFileSync(join(v4.profile, 'package.json'), 'utf8'))
  assert.deepEqual(v4Manifest.dsh.profile.bundles, ['@xmanrui/dsh-im'])

  const v3 = profileFixture(t, { version: '3.2.0', bundles: ['@xmanrui/dsh-im'] })
  const v3Result = reconcileKnownPluginCompatibility(v3.profile, '@xmanrui/dsh-im')
  assert.equal(v3Result.status, 'incompatible')
  const v3Manifest = JSON.parse(readFileSync(join(v3.profile, 'package.json'), 'utf8'))
  assert.deepEqual(v3Manifest.dsh.profile.bundles, [])
})

test('dsh-im v3 remains incompatible and is not described as absent from the profile layer', (t) => {
  const { profile } = profileFixture(t, { version: '3.2.0', bundles: [] })
  const result = inspectKnownPluginCompatibility(profile, '@xmanrui/dsh-im')
  assert.equal(result.status, 'incompatible')

  const activation = verifyActivation('tender', '@xmanrui/dsh-im', new Set(), profile)
  assert.equal(activation.state, 'inert')
  assert.match(activation.reasons.join(' '), /不兼容|incompatible/i)
  assert.doesNotMatch(activation.reasons.join(' '), /未成为 profile|not a profile-layer/i)
})

test('client-only plugins are compatible and honestly reported as pending restart', (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'agent-pi-dshmarket-client-only-'))
  t.after(() => rmSync(profile, { recursive: true, force: true }))
  const plugin = join(profile, 'node_modules/example-client')
  write(join(plugin, 'package.json'), `${JSON.stringify({
    name: 'example-client',
    version: '1.0.0',
    main: './index.js',
    dsh: { client: { platform: 'web' } },
  })}\n`)
  write(join(plugin, 'index.js'), 'export {}\n')
  write(join(profile, 'package.json'), `${JSON.stringify({
    dependencies: { 'example-client': '^1.0.0' },
    dsh: { profile: { bundles: [] } },
  })}\n`)

  const activation = verifyActivation('tender', 'example-client', new Set(), profile)
  assert.equal(activation.state, 'restart')
  assert.match(activation.reasons.join(' '), /待重启|next boot/i)
})

test('market labels expose compatible, incompatible, and pending-restart states', () => {
  const locales = readFileSync(new URL('../vendor/dshmarket/src/client/locales.ts', import.meta.url), 'utf8')
  assert.match(locales, /stateLive:\s*'已生效'/)
  assert.match(locales, /stateRestart:\s*'已安装，重启后生效'/)
  assert.match(locales, /stateInert:\s*'已安装，未生效'/)
  assert.doesNotMatch(locales, /已安装但未成为 profile 层/)
  const compiled = readFileSync(new URL('../vendor/dshmarket/client/client.js', import.meta.url), 'utf8')
  assert.match(compiled, /stateLive: "已生效"/)
  assert.match(compiled, /stateRestart: "已安装，重启后生效"/)
  assert.match(compiled, /stateInert: "已安装，未生效"/)
  assert.doesNotMatch(compiled, /已安装但未成为 profile 层/)
})

test('profile initialization prepares v4 before applying the bundle filter', () => {
  const init = readFileSync(new URL('./init-tender-profile.mjs', import.meta.url), 'utf8')
  assert.match(init, /prepareKnownPluginCompatibility/)
  assert.doesNotMatch(init, /return name === DSH_IM_NAME/)
})

test('email using the removed settings registration is explicitly incompatible and untouched', t => {
  const { profile } = profileFixture(t)
  const plugin = join(profile, 'node_modules/dsh-email')
  write(join(plugin, 'package.json'), JSON.stringify({ name: 'dsh-email', version: '0.13.2', main: 'lib/index.js' }))
  const source = 'const settingsScope = ctx.settings.register("email", schema)\n'
  write(join(plugin, 'lib/runtime.js'), source)
  const status = inspectKnownPluginCompatibility(profile, 'dsh-email')
  assert.equal(status.status, 'incompatible')
  assert.match(status.reason, /settings\.register/)
  assert.match(status.reason, /保留插件和账号配置/)
  assert.equal(readFileSync(join(plugin, 'lib/runtime.js'), 'utf8'), source)
})
