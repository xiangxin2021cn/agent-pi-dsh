import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '../vendor/deepseek-harness/vendor/cordis/lib/index.js'
import { apply } from '../vendor/anysearch-dsh/lib/index.js'

test('AnySearch supplies a fetch provider and leaves native web_fetch registration to the Web preset', () => {
  const tools = new Map(), search = [], fetch = [], sections = []
  const providers = {
    credentials: { resolve: async () => undefined },
    web: { registerSearchProvider: value => search.push(value), registerFetchProvider: value => fetch.push(value) },
    tools: { get: name => tools.get(name), register: tool => tools.set(tool.name, tool) },
    systemPrompt: { section: value => sections.push(value), getSectionOrder: () => 1 },
  }
  function install() {
    const ctx = new Context()
    for (const [key, value] of Object.entries(providers)) ctx.provide(key, value)
    apply(ctx, {})
    const status = ctx.get('anysearchStatus')
    assert.equal(status.typertRemote.serviceKey, 'anysearchStatus')
    assert.equal(typeof status.status, 'function')
  }
  install()
  assert.equal(search[0].id, 'anysearch')
  assert.equal(fetch[0].id, 'anysearch')
  assert.equal(tools.has('web_fetch'), false, 'disabled native tools stay disabled')
  assert.ok(tools.has('anysearch_capabilities'))
  const native = { name: 'web_fetch' }
  tools.set(native.name, native)
  install()
  assert.equal(tools.get('web_fetch'), native, 'existing native tool must never be replaced')
  assert.equal(sections.length, 0, 'the preset owns the native tool prompt section')
})
