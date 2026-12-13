import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve, sep } from 'node:path'
import { AP_I18N, AP_LANGUAGE_DEFINITIONS } from '../bundles/tender-web/src/client/locales/catalog.js'

const root = resolve(import.meta.dirname, '..'), market = join(root, 'vendor/dshmarket/src/client')
const store = join(root, 'vendor/deepseek-harness/node_modules/.pnpm'), require = createRequire(import.meta.url)
function dependency(name, entry = '') {
  const folder = readdirSync(store).find(row => row.startsWith(name + '@'))
  assert.ok(folder, 'Existing test dependency missing: ' + name)
  return join(store, folder, 'node_modules', name, entry)
}

test('real MarketSection keeps explicit checks available and preserves update/source-confirmation requests', { timeout: 90000 }, async () => {
  // Use the React peer selected by this renderer, including its JSX runtime.
  const renderer = createRequire(dependency('react-dom', 'package.json'))
  const { build, stop } = require(dependency('esbuild', 'lib/main.js'))
  const { JSDOM } = require(dependency('jsdom')), React = renderer('react')
  const scratch = mkdtempSync(join(tmpdir(), 'ap-market-ui-388-'))
  const primitiveNames = new Set()
  for (const file of readdirSync(market).filter(name => /\.(?:ts|tsx)$/.test(name))) {
    const text = readFileSync(join(market, file), 'utf8')
    for (const match of text.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]@deepseek-ai\/dsh-client-ui-primitives['"]/g)) {
      for (const item of match[1].split(',').map(value => value.trim()).filter(value => value && !value.startsWith('type '))) primitiveNames.add(item.split(/\s+as\s+/)[0])
    }
  }
  for (const [, name] of readFileSync(join(market, 'icons.ts'), 'utf8').matchAll(/'(Icon\w+Regular)'/g)) primitiveNames.add(name)
  // Presentation primitives are simple DOM seats; all MarketSection hooks,
  // request handlers, source-matching logic and translations remain actual source.
  const primitiveStub = `import React from 'react';const h=React.createElement;
const components={Button:({children,onClick,disabled,title,type='button',...props})=>h('button',{onClick,disabled,title,type,'aria-label':props['aria-label']},children),Input:({value,onChange,placeholder,disabled,...props})=>h('input',{value,onChange,placeholder,disabled,'aria-label':props['aria-label']}),Modal:({open,title,description,children,footer})=>open?h('section',{role:'dialog','aria-label':title},h('h3',null,title),h('p',null,description),children,footer):null,Tooltip:({children})=>h(React.Fragment,null,children),Menu:({anchor,open,children})=>h('div',null,anchor,open?children:null),Toast:({text})=>h('span',null,text)};
${[...primitiveNames].map(name => `export const ${name}=components.${name}||(({children})=>h('span',null,children));`).join('\n')}`
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://127.0.0.1/' })
  const previous = new Map(), calls = [], controllers = [], errors = []
  let view, loaded, checkReply, pendingCheck, installedSpec = '1.73.6', restoreRequired = false, holdInstalled = true, otherEnabled = false, holdGeneralUpdates = false, generalUpdatesFailure
  const pendingInstalled = [], pendingGeneralUpdates = []
  const self = { name: 'dshmarket', owner: 'dsh-market', url: 'https://github.com/dsh-market/dsh-market', npm: 'dshmarket', category: 'tools', description: { zh: '隔离市场案例' } }
  const other = { name: 'neutral-office-plugin', owner: 'neutral', url: 'https://github.com/example/neutral-office-plugin', npm: 'neutral-office-plugin', category: 'tools', description: { zh: '中立隔离插件' } }
  const status = update => ({ version: '1.73.6', latest: update ? '1.73.7' : '1.73.6', updateAvailable: update, ...(update ? { eligibleVersion: '1.73.7' } : {}), ...(restoreRequired ? { restoreRequired: true, productBundled: true } : {}) })
  let updates = { dshmarket: status(false) }
  const response = (body, code = 200) => Response.json(body, { status: code })
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node,
    MutationObserver: dom.window.MutationObserver, localStorage: dom.window.localStorage,
    sessionStorage: dom.window.sessionStorage, getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (input, init = {}) => {
      const url = new URL(String(input), dom.window.location.href)
      assert.equal(url.origin, 'http://127.0.0.1', 'Fixture must not contact external HTTP')
      const call = { path: url.pathname + url.search, method: init.method || 'GET', init, body: init.body ? JSON.parse(init.body) : undefined }; calls.push(call)
      if (url.pathname === '/dsh-market/updates' && url.searchParams.get('scope') === 'market') {
        assert.ok(init.signal, 'The explicit market check must remain bounded')
        assert.equal(url.search, '?force=1&scope=market'); assert.equal(init.cache, 'no-store')
        return await new Promise((resolveReply, reject) => {
          pendingCheck = { resolve: resolveReply, reject }
          init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
          if (checkReply) checkReply(resolveReply, reject)
        })
      }
      if (url.pathname === '/dsh-market/installed') {
        if (holdInstalled) await new Promise(resolveInstalled => pendingInstalled.push(resolveInstalled))
        return response({ installed: { dshmarket: installedSpec, ...(otherEnabled ? { [other.name]: '1.0.0' } : {}) }, present: ['dshmarket', ...(otherEnabled ? [other.name] : [])], live: [], disabled: [], bundles: ['dshmarket', ...(otherEnabled ? [other.name] : [])], repoIdentities: { dshmarket: ['dsh-market/dsh-market'] } })
      }
      if (url.pathname === '/dsh-market/updates') {
        if (holdGeneralUpdates) await new Promise(resolveUpdates => pendingGeneralUpdates.push(resolveUpdates))
        if (generalUpdatesFailure === 'http') return response({}, 503)
        if (generalUpdatesFailure === 'invalid') return response({ updates: null })
        return response({ updates })
      }
      if (url.pathname === '/dsh-market/registry') return response({ registry: { updated: 'isolated-388', count: otherEnabled ? 2 : 1, categories: { tools: { zh: '工具', en: 'Tools' } }, plugins: [self, ...(otherEnabled ? [other] : [])] }, hostVersion: '0.2.3-alpha.3' })
      if (url.pathname === '/dsh-market/status') return response({ busy: false, active: false, boot: 'isolated-388', pnpm: true, version: '1.73.6', installed: { dshmarket: installedSpec }, runningAgents: [] })
      if (url.pathname === '/dsh-market/update') return response({ ok: true, skipped: 'current' })
      if (url.pathname === '/dsh-market/discovery-compatibility') return response({ hostVersion: '0.2.3-alpha.3', plugins: {} })
      if (url.pathname === '/dsh-market/update-notifications' && call.method === 'POST') return response({})
      assert.equal(call.method, 'GET', 'Unexpected mutation request: ' + call.path)
      return response({})
    },
  }
  const timeoutDescriptor = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout')
  const oldConsoleError = console.error
  try {
    for (const [key, value] of Object.entries(globals)) { previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { value, configurable: true, writable: true }) }
    Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: ms => { assert.equal(ms, 30000); const controller = new AbortController(); controllers.push(controller); return controller.signal } })
    console.error = (...args) => errors.push(args.map(String).join(' '))
    await build({ stdin: { contents: `export {MarketSection,resetHostCompatibilityCache} from ${JSON.stringify(join(market, 'MarketSection.tsx'))};export {zh,en,ja,maintenanceLocales} from ${JSON.stringify(join(market, 'locales.ts'))}`, resolveDir: root, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', outfile: join(scratch, 'market.cjs'), logLevel: 'silent', plugins: [{ name: 'isolated-dom-seats', setup(bundler) {
      bundler.onResolve({ filter: /^@deepseek-ai\/dsh-client-ui-primitives$/ }, () => ({ path: 'primitives', namespace: 'fixture' }))
      bundler.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: primitiveStub, loader: 'js' }))
      bundler.onResolve({ filter: /\.css$/ }, () => ({ path: 'css', namespace: 'fixture-css' }))
      bundler.onLoad({ filter: /.*/, namespace: 'fixture-css' }, () => ({ contents: 'export default new Proxy({}, {get:(_target,key)=>String(key)})', loader: 'js' }))
      bundler.onResolve({ filter: /^(?:react|react-dom)(?:\/.*)?$/ }, args => ({ path: renderer.resolve(args.path), external: true }))
    } }] }); stop()
    loaded = require(join(scratch, 'market.cjs'))
    const { createRoot } = renderer('react-dom/client'), { act } = React
    let localeSnapshot = { active: 'zh' }
    const localeListeners = new Set(), locale = { subscribe: fn => { localeListeners.add(fn); return () => localeListeners.delete(fn) }, getSnapshot: () => localeSnapshot }
    const dictionaries = { zh: loaded.zh, en: loaded.en, ja: loaded.ja, ...loaded.maintenanceLocales }
    const props = { t: key => dictionaries[localeSnapshot.active]?.[key] || loaded.en[key] || key, locale, theme: { setTheme() {} }, themeStore: { subscribe: () => () => {}, getSnapshot: () => null }, surface: 'plugins' }
    const tick = async () => { await act(async () => { await new Promise(resolveTick => setTimeout(resolveTick, 15)) }) }
    const button = label => [...dom.window.document.querySelectorAll('button')].find(node => node.textContent.trim() === label)
    const click = async node => { assert.ok(node, 'Expected button is rendered'); await act(async () => node.click()); await tick() }
    const selectLanguage = async definition => {
      await act(async () => { localeSnapshot = { active: definition.id }; dom.window.document.documentElement.lang = definition.documentLang; dom.window.document.documentElement.dir = definition.rtl ? 'rtl' : 'ltr'; localeListeners.forEach(fn => fn()) })
      await tick()
    }
    const maintenanceKeys = ['marketCheck', 'marketChecking', 'marketCheckAvailable', 'marketCheckCurrent', 'marketCheckFailed', 'checkUnconfirmed', 'marketUpdate', 'updating', 'restoreOnline', 'restoreProceed', 'cancel', 'restoreHint', 'restoreNameOnlyHint', 'restoreProductMarketHint']
    for (const { id } of AP_LANGUAGE_DEFINITIONS) {
      for (const key of maintenanceKeys) {
        assert.equal(typeof dictionaries[id]?.[key], 'string', id + ':' + key)
        assert.deepEqual(dictionaries[id][key].match(/\{\d+\}/g) || [], loaded.en[key].match(/\{\d+\}/g) || [], 'Placeholder contract ' + id + ':' + key)
      }
      for (const key of ['files.expand', 'files.collapse', 'lang.switchFailed']) assert.equal(typeof AP_I18N[id]?.[key], 'string', id + ':' + key)
    }
    const mount = async (reset = true) => { if (reset) loaded.resetHostCompatibilityCache(); view = createRoot(dom.window.document.querySelector('#root')); await act(async () => view.render(React.createElement(loaded.MarketSection, props))); await tick(); await tick() }
    const historicalFailure = { id: 'op-4', kind: 'update', name: 'dshmarket', state: 'failed', reason: '旧操作 ERR_PNPM_UNEXPECTED_STORE，恢复未验证' }
    dom.window.localStorage.setItem('dshm-settled-v1', JSON.stringify([historicalFailure]))
    await mount()
    await click(button(loaded.zh.opTitle))
    assert.ok(dom.window.document.body.textContent.includes(loaded.zh.opHistorical))
    assert.ok(dom.window.document.body.textContent.includes(historicalFailure.reason))
    assert.ok(!dom.window.document.body.textContent.includes(loaded.zh.opCurrentInstalled.replace('{0}', '1.73.6')), 'No current inventory claim while initial installed request is pending')
    assert.ok(button(loaded.zh.marketCheck), 'Check remains present with no available update'); assert.equal(button(loaded.zh.marketCheck).disabled, false); assert.equal(button(loaded.zh.marketUpdate), undefined)
    checkReply = undefined; await click(button(loaded.zh.marketCheck))
    assert.equal(button(loaded.zh.marketChecking).disabled, true)
    await act(async () => pendingCheck.resolve(response({ updates }))); await tick()
    assert.equal(button(loaded.zh.marketCheck).disabled, false); assert.match(dom.window.document.body.textContent, /没有确认到更高版本/)
    holdInstalled = false
    await act(async () => pendingInstalled.splice(0).forEach(resolveInstalled => resolveInstalled())); await tick()
    assert.ok(dom.window.document.body.textContent.includes(loaded.zh.opCurrentInstalled.replace('{0}', '1.73.6')), 'A fresh present inventory entry is shown separately from the retained historical failure')
    assert.ok(dom.window.document.body.textContent.includes(historicalFailure.reason))
    const [stored, ...extra] = JSON.parse(dom.window.localStorage.getItem('dshm-settled-v1'))
    const { boot, settledAt, ...evidence } = stored
    assert.deepEqual(extra, [])
    assert.equal(boot, 'isolated-388')
    assert.ok(Number.isFinite(settledAt) && settledAt > 0)
    assert.deepEqual(evidence, historicalFailure, 'Restored failure evidence must survive the settlement metadata upgrade')
    checkReply = resolveReply => resolveReply(response({}, 503)); await click(button(loaded.zh.marketCheck))
    assert.equal(button(loaded.zh.marketCheck).disabled, false); assert.ok(dom.window.document.body.textContent.includes(loaded.zh.marketCheckFailed))
    checkReply = resolveReply => resolveReply(response({ updates: { dshmarket: { updateAvailable: false } } })); await click(button(loaded.zh.marketCheck))
    assert.equal(button(loaded.zh.marketCheck).disabled, false); assert.ok(dom.window.document.body.textContent.includes(loaded.zh.marketCheckFailed), 'Missing latest is failure rather than latest-version claim')
    checkReply = undefined; await click(button(loaded.zh.marketCheck)); assert.equal(button(loaded.zh.marketChecking).disabled, true)
    await act(async () => controllers.at(-1).abort(new DOMException('Isolated timeout', 'TimeoutError'))); await tick()
    assert.equal(button(loaded.zh.marketCheck).disabled, false); assert.ok(dom.window.document.body.textContent.includes(loaded.zh.marketCheckFailed))
    assert.equal(calls.filter(row => row.path === '/dsh-market/update').length, 0, 'Checks never install')
    updates = { dshmarket: status(true) }; checkReply = resolveReply => resolveReply(response({ updates })); await click(button(loaded.zh.marketCheck))
    for (const language of AP_LANGUAGE_DEFINITIONS) {
      await selectLanguage(language)
      const dictionary = dictionaries[language.id]
      assert.ok(button(dictionary.marketCheck)); assert.ok(button(dictionary.marketUpdate))
      assert.ok(dom.window.document.querySelector('[role=status]').textContent.includes(dictionary.marketCheckAvailable.replace('{0}', '1.73.7')), 'Existing result follows locale changes: ' + language.id)
      checkReply = resolveReply => resolveReply(response({}, 503)); await click(button(dictionary.marketCheck))
      assert.equal(button(dictionary.marketCheck).disabled, false); assert.ok(dom.window.document.body.textContent.includes(dictionary.marketCheckFailed))
      checkReply = resolveReply => resolveReply(response({ updates })); await click(button(dictionary.marketCheck))
      assert.ok(button(dictionary.marketUpdate)); assert.ok(dom.window.document.body.textContent.includes(dictionary.marketCheckAvailable.replace('{0}', '1.73.7')))
    }
    await selectLanguage(AP_LANGUAGE_DEFINITIONS[0])
    assert.ok(button(loaded.zh.marketUpdate)); await click(button(loaded.zh.marketUpdate))
    assert.deepEqual(calls.filter(row => row.path === '/dsh-market/update').map(row => [row.method, row.body]), [['POST', { name: 'dshmarket', eligibleVersion: '1.73.7' }]])
    await act(async () => view.unmount()); view = undefined; dom.window.sessionStorage.clear()
    installedSpec = 'link:C:/isolated-neutral-market'; restoreRequired = true; updates = { dshmarket: status(true) }
    await mount(); const before = calls.filter(row => row.path === '/dsh-market/update').length
    await click(button(loaded.zh.restoreOnline))
    assert.ok(dom.window.document.querySelector('[role=dialog]')); assert.equal(calls.filter(row => row.path === '/dsh-market/update').length, before, 'Source replacement waits for explicit confirmation')
    await click(button(loaded.zh.cancel)); assert.equal(dom.window.document.querySelector('[role=dialog]'), null)
    assert.equal(calls.filter(row => row.path === '/dsh-market/update').length, before)
    await click(button(loaded.zh.restoreOnline)); await click(button(loaded.zh.restoreProceed))
    assert.deepEqual(calls.filter(row => row.path === '/dsh-market/update').at(-1).body, { name: 'dshmarket', restore: true })
    for (const language of AP_LANGUAGE_DEFINITIONS) {
      await selectLanguage(language)
      const dictionary = dictionaries[language.id]
      await click(button(dictionary.restoreOnline))
      const dialog = dom.window.document.querySelector('[role=dialog]')
      assert.ok(dialog.textContent.includes(dictionary.restoreProductMarketHint), 'Product source-confirmation explanation: ' + language.id)
      assert.ok(button(dictionary.restoreProceed)); await click(button(dictionary.cancel)); assert.equal(dom.window.document.querySelector('[role=dialog]'), null)
    }
    assert.equal(calls.filter(row => row.path === '/dsh-market/update').length, 2, 'Language changes and cancelled confirmations never install')
    await selectLanguage(AP_LANGUAGE_DEFINITIONS[0])
    await act(async () => view.unmount()); view = undefined; dom.window.sessionStorage.clear()
    dom.window.sessionStorage.setItem('dshm-tab', 'installed')
    otherEnabled = true; restoreRequired = false; installedSpec = '1.73.6'
    updates = { dshmarket: status(false), [other.name]: { kind: 'npm', version: '1.0.0', current: '1.0.0', latest: '2.0.0', updateAvailable: true } }
    await mount()
    assert.ok(button(loaded.zh.update + ' v2.0.0'), 'The unrelated plugin has a confirmed upgrade before the market-only check')
    checkReply = resolveReply => resolveReply(response({ updates: { dshmarket: status(false) } }))
    await click(button(loaded.zh.marketCheck))
    assert.ok(button(loaded.zh.update + ' v2.0.0'), 'A market-only result preserves the unrelated plugin update state')
    await act(async () => view.unmount()); view = undefined; dom.window.sessionStorage.clear()
    dom.window.sessionStorage.setItem('dshm-tab', 'installed')
    holdGeneralUpdates = true
    updates = { dshmarket: { kind: 'npm', version: '1.73.6', latest: null, updateAvailable: false }, [other.name]: { kind: 'npm', version: '1.0.0', latest: null, updateAvailable: false } }
    await mount()
    assert.ok(dom.window.document.body.textContent.includes(loaded.zh.marketChecking), 'The initial update request is visibly pending')
    await act(async () => pendingGeneralUpdates.splice(0).forEach(resolveUpdates => resolveUpdates())); await tick()
    for (const language of AP_LANGUAGE_DEFINITIONS) {
      await selectLanguage(language)
      assert.ok(dom.window.document.body.textContent.includes(dictionaries[language.id].checkUnconfirmed), 'Unknown network result remains unconfirmed: ' + language.id)
      assert.equal(dom.window.document.querySelectorAll('[title="' + dictionaries[language.id].upToDate + '"]').length, 0, 'Unknown is never labelled up to date: ' + language.id)
    }
    assert.equal(calls.filter(row => row.path === '/dsh-market/update').length, 2, 'Read-only network cases never install')
    await selectLanguage(AP_LANGUAGE_DEFINITIONS[0])
    await act(async () => view.unmount()); view = undefined; dom.window.sessionStorage.clear()
    dom.window.sessionStorage.setItem('dshm-tab', 'installed')
    generalUpdatesFailure = 'http'
    await mount()
    checkReply = resolveReply => resolveReply(response({ updates: { dshmarket: status(true) } }))
    await click(button(loaded.zh.marketCheck))
    await act(async () => pendingGeneralUpdates.splice(0).forEach(resolveUpdates => resolveUpdates())); await tick()
    assert.ok(button(loaded.zh.marketUpdate), 'A late full-list failure preserves the separately confirmed market result')
    await act(async () => view.unmount()); view = undefined; dom.window.sessionStorage.clear()
    holdGeneralUpdates = false
    const knownUpdates = { dshmarket: status(false), [other.name]: { kind: 'npm', version: '1.0.0', current: '1.0.0', latest: '2.0.0', updateAvailable: true } }
    const savedQueue = JSON.stringify([{ kind: 'update', name: other.name, url: other.url }])
    for (const failure of ['http', 'invalid']) {
      generalUpdatesFailure = undefined; updates = knownUpdates
      await mount()
      await act(async () => view.unmount()); view = undefined; dom.window.sessionStorage.clear()
      dom.window.sessionStorage.setItem('dshm-tab', 'installed')
      dom.window.localStorage.setItem('dshm-queue-v1', savedQueue)
      generalUpdatesFailure = failure
      const beforeFailure = calls.filter(row => row.method === 'POST' && row.path === '/dsh-market/update').length
      await mount(false)
      await act(async () => { await new Promise(resolveWait => setTimeout(resolveWait, 2100)) }); await tick()
      assert.equal(dom.window.localStorage.getItem('dshm-queue-v1'), savedQueue, 'Failed fresh snapshot retains the durable queue: ' + failure)
      assert.equal(calls.filter(row => row.method === 'POST' && row.path === '/dsh-market/update').length, beforeFailure, 'Cached update cannot authorize queue execution: ' + failure)
      assert.ok(dom.window.document.body.textContent.includes(loaded.zh.checkUnconfirmed), 'Failed fresh snapshot settles as unconfirmed: ' + failure)
      await act(async () => view.unmount()); view = undefined; dom.window.sessionStorage.clear()
    }
    generalUpdatesFailure = undefined; updates = knownUpdates
    const beforeFresh = calls.filter(row => row.path === '/dsh-market/update').length
    await mount(false)
    await act(async () => { await new Promise(resolveWait => setTimeout(resolveWait, 2100)) }); await tick()
    const freshPosts = calls.filter(row => row.path === '/dsh-market/update').slice(beforeFresh)
    assert.equal(freshPosts.length, 1, 'Fresh successful snapshots allow the retained neutral queue to resume')
    assert.equal(freshPosts[0].body.name, other.name)
    assert.equal(errors.length, 0, errors.join('\n'))
    console.log(JSON.stringify({ marketDom: { languages: AP_LANGUAGE_DEFINITIONS.map(row => row.id), maintenancePlaceholderParity: true, liveResultLanguage: true, alwaysAvailable: true, initialInstalledAliasRace: true, forceGet: true, pendingDisabled: true, successFailureMalformedAndTimeoutRelease: true, unchangedExistingPost: true, sourceReplacementConfirmationAndCancel: true, scopedResultPreservesOtherUpdates: true, pendingAndUnknownDiffer: true, unknownNeverLatest: true, lateFullFailurePreservesSelf: true, failedFreshSnapshotNeverResumesCachedQueue: true, freshSnapshotResumesNeutralQueue: true, pageErrors: errors.length, realHttpRequests: 0, realInstallations: 0, modelRequests: 0 } }))
  } finally {
    if (view) await React.act(async () => view.unmount())
    stop(); dom.window.close(); console.error = oldConsoleError
    if (timeoutDescriptor) Object.defineProperty(AbortSignal, 'timeout', timeoutDescriptor)
    for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key] }
    const safe = realpathSync(scratch), parent = realpathSync(tmpdir()) + sep
    assert.ok(safe.startsWith(parent) && basename(safe).startsWith('ap-market-ui-388-')); rmSync(safe, { recursive: true, force: true })
  }
})
