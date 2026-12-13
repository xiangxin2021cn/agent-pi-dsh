import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { attachHttp } from '../../tender-host/src/http.ts'
import { addKbContent, formatSelectedKbContext, getKbTaskSlugs, searchKb, setKbTaskSlugs, stageKbContent } from '../../tender-host/src/kb.ts'
import { AP_I18N, AP_LANGUAGE_DEFINITIONS } from '../src/client/locales/catalog.js'

const store = fileURLToPath(new URL('../../../vendor/deepseek-harness/node_modules/.pnpm/', import.meta.url))
const modules = name => join(store, readdirSync(store).find(folder => folder.startsWith(name + '@')), 'node_modules')
const require = createRequire(import.meta.url)

test('composer menu copy is available in every product locale', () => {
  for (const { id } of AP_LANGUAGE_DEFINITIONS) {
    for (const key of ['nav.kb', 'kb.menuScope', 'kb.menuCount', 'kb.menuEmpty', 'kb.menuFailed', 'kb.menuRetry', 'kb.clear', 'kb.cat.自定义', 'kb.cat.未分类']) {
      assert.ok(AP_I18N[id][key], id + ' ' + key)
    }
  }
})

test('the built + action selects real host sources for native Send and Enter, with retry and session isolation', async t => {
  const { JSDOM } = require(join(modules('jsdom'), 'jsdom'))
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' })
  const { window } = dom
  const { document } = window
  const cwd = mkdtempSync(join(tmpdir(), 'ap-kbc-'))
  const env = { AGENT_PI_KB_ROOT: join(cwd, 'kb'), AGENT_PI_SKILLS_ROOT: join(cwd, 'skills'), DSH_HOME: cwd }
  const previous = { ...process.env }
  Object.assign(process.env, env)
  const disposers = []
  t.after(async () => {
    for (const dispose of disposers.reverse()) await dispose()
    for (const key of Object.keys(env)) if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]
    rmSync(cwd, { recursive: true, force: true })
    dom.window.close()
  })

  let handler, hold
  let rejectSave = false
  attachHttp({
    webServer: { register(route) { handler = route.handler } },
    getAgent: id => rejectSave ? undefined : { session: { id, header: { cwd } } },
  })
  async function fetch(url, init = {}) {
    if (init.method === 'POST' && hold) await hold.promise
    const request = Object.assign(Readable.from([init.body || '']), { method: init.method || 'GET', url })
    let status, body
    await handler(request, { writeHead(code) { status = code }, end(text) { body = text } })
    return new Response(body, { status })
  }
  const globals = { window, document, fetch, Node: window.Node, NodeFilter: window.NodeFilter, HTMLElement: window.HTMLElement,
    setInterval: () => 0, clearInterval: () => {}, requestAnimationFrame: fn => setTimeout(fn, 0), sessionStorage: window.sessionStorage, localStorage: window.localStorage,
    CustomEvent: window.CustomEvent, MutationObserver: window.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true }
  for (const [key, value] of Object.entries(globals)) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
    disposers.push(() => prior ? Object.defineProperty(globalThis, key, prior) : Reflect.deleteProperty(globalThis, key))
  }
  window.localStorage.setItem('agent-pi:language:v1', 'zh')
  const reactRoot = modules('react-dom')
  const React = require(join(reactRoot, 'react'))
  const { createRoot } = require(join(reactRoot, 'react-dom/client.js'))
  const root = createRoot(document.querySelector('#root'))
  disposers.push(() => React.act(async () => root.unmount()))

  for (const [slug, category] of [['rain-code', '规范'], ['rain-contract', '合同']]) {
    addKbContent({ fileName: slug + '.md', name: slug, slug, category, folderName: 'Rainfall', text: '# ' + slug + '\n\nDaily rainfall records shall be kept for the full project duration.\n' })
  }
  stageKbContent({ fileName: 'pending.md', slug: 'pending', text: 'Waiting for parsing', category: '自定义' })
  setKbTaskSlugs('old', ['rain-contract'])
  let command, Overlay, factory
  const sent = [], notices = []
  let sessionId = 'old'
  const state = { phase: 'plain', draft: 'Check rainfall', draftRev: 1, attachmentIds: ['file-id'] }
  const input = {
    state: { getSnapshot: () => ({ ...state }) }, focus() {}, notify: (_, text) => notices.push(text),
    submit: (...args) => sent.push({ args, context: formatSelectedKbContext(sessionId) }),
  }
  const original = input.submit
  const services = {
    commandUi: { register(definition) { command = definition } },
    conversation: { input: { for: () => input } }, sessions: { scope: id => ({ sessionId: id }) },
    slots: {
      inject(name, fn) { if (name === 'conversation.input.overlay') fn() },
      register(definition, component) { if (definition.id === 'agent-pi-kb-menu') Overlay = component },
    },
  }
  window.__ModuleLoader__ = { load(definition) { factory = definition.factory } }
  Function(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'))()
  const client = factory(name => require(join(reactRoot, name)))
  client.apply({
    slots: { inject() {} },
    effect: fn => disposers.push(fn()),
    inject(names, fn) { if (names.includes('commandUi')) fn(services) },
  })
  const mount = async id => {
    sessionId = id
    const useSessions = selector => selector({ byId: { [id]: { id, cwd, retainedBy: { mainView: 1 } } } })
    await React.act(async () => root.render(React.createElement(Overlay, { sessionId, useSessions })))
  }
  const open = () => React.act(async () => command.ui.run({ sessionId }))
  const box = slug => document.querySelector('.ap-kb-option input[value="' + slug + '"]')
  const click = element => React.act(async () => element.click())
  await mount('old')
  assert.equal(command.name, 'knowledge-base')
  assert.equal(command.label(), '知识库')
  assert.equal(command.available({ sessionId: 'child' }), false)
  assert.equal(command.available({ sessionId }), true)
  await open()
  assert.ok(document.querySelector('[role=group][aria-label="规范"]'))
  assert.ok(document.querySelector('[role=group][aria-label="合同"]'))
  assert.equal(box('rain-contract').checked, true)
  assert.equal(box('rain-code').checked, false)
  assert.equal(box('pending').disabled, true)
  assert.match(document.querySelector('[aria-label="合同"] .ap-kb-folder-name').textContent, /Rainfall/)
  await React.act(async () => {
    const search = document.querySelector('[type=search]')
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, 'rain-code')
    search.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
  assert.equal(box('rain-contract'), null)
  assert.ok(box('rain-code'))
  await mount('new')
  assert.equal(box('rain-contract'), null)
  await open()
  assert.equal(box('rain-contract').checked, false)
  hold = Promise.withResolvers()
  await click(box('rain-code'))
  input.submit('steer', 'enter')
  assert.equal(sent.length, 0)
  await React.act(async () => hold.resolve())
  hold = undefined
  assert.deepEqual(sent[0].args, ['steer', 'enter'])
  assert.match(sent[0].context, /rain-code/)
  assert.doesNotMatch(sent[0].context, /rain-contract/)
  assert.equal(state.draft, 'Check rainfall')
  assert.deepEqual([...new Set(searchKb('rainfall', { slugs: getKbTaskSlugs('new') }).map(hit => hit.slug))], ['rain-code'])
  await click(box('rain-contract'))
  assert.deepEqual(getKbTaskSlugs('new'), ['rain-code', 'rain-contract'])
  rejectSave = true
  await click(document.querySelector('.ap-kb-menu header button'))
  await React.act(async () => input.submit('queue', 'click'))
  assert.equal(sent.length, 1)
  assert.match(notices[0], /未保存/)
  rejectSave = false
  await click(document.querySelector('.ap-kb-menu [role=alert] button'))
  input.submit('queue', 'click')
  assert.equal(sent[1].context, '')
  assert.deepEqual(getKbTaskSlugs('old'), ['rain-contract'])
  await React.act(async () => { document.querySelector('[type=search]').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  assert.equal(document.querySelector('.ap-kb-menu'), null)
  await open()
  hold = Promise.withResolvers()
  await click(box('rain-code'))
  input.submit('queue', 'click')
  state.draftRev += 1
  await React.act(async () => hold.resolve())
  assert.equal(sent.length, 2, 'edits while a save is pending keep the new draft')
  hold = Promise.withResolvers()
  await click(box('rain-contract'))
  input.submit('queue', 'click')
  await mount('old')
  await React.act(async () => hold.resolve())
  assert.equal(sent.length, 2, 'never send a delayed draft after switching sessions')
  await React.act(async () => root.render(null))
  assert.equal(input.submit, original)
})
