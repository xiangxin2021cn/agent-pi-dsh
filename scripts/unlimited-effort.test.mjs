import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { apply, ROUTE_STATE } from '../vendor/dsh-unlimited-effort/src/index.js'
import { currentEffort, sessionIdOf } from '../vendor/dsh-unlimited-effort/src/gate.js'

test('prepared request effort wins over the agent and the last request header', () => {
  const agent = {
    id: 'agent-id',
    model: { current: () => ({ reasoningEffort: 'max' }) },
    options: { reasoningEffort: 'xhigh' },
    session: { id: 'session-id', requestHeader: () => ({ config: { reasoningEffort: 'max' } }) },
  }
  assert.equal(currentEffort({ agent, modelSelection: { reasoningEffort: 'high' } }), 'high')
  assert.equal(currentEffort({ agent, modelSelection: {} }), undefined)
  assert.equal(currentEffort({ scope: agent }), 'max')
  assert.equal(sessionIdOf({ session: agent.session }), 'session-id')
})

test('plugin only changes the selected owner session and keeps all request controls', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'agent-pi-unlimited-effort-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  })

  let section, variable, route, requestHook
  const runEffect = (setup) => setup()
  apply({
    systemPrompt: {
      section(value) { section = value },
      variable(name, provider) {
        assert.equal(name, 'unlimited_notice')
        variable = provider
      },
    },
    effect: runEffect,
    on(event, hook) {
      assert.equal(event, 'agent/request')
      requestHook = hook
    },
    inject(names, callback) {
      assert.deepEqual(names, ['webServer'])
      callback({ effect: runEffect, webServer: { register(value) { route = value } } })
    },
  })
  assert.equal(route.auth, 'required')
  assert.equal(route.path, ROUTE_STATE)

  async function call(method, options = {}) {
    const { kind = 'owner', address = '127.0.0.1', type = 'application/json', data } = options
    const request = Object.assign(Readable.from(data === undefined ? [] : [Buffer.from(JSON.stringify(data))]), {
      method,
      url: ROUTE_STATE + '?sessionId=session-one',
      socket: { remoteAddress: address },
      headers: { 'content-type': type },
    })
    let body
    const response = { setHeader() {}, end(value) { body = JSON.parse(value) } }
    await route.handler(request, response, kind === 'anonymous' ? undefined : { principal: { kind } })
    return { status: response.statusCode, body }
  }

  const one = { session: { id: 'session-one' }, modelSelection: { reasoningEffort: 'max' } }
  const other = { session: { id: 'session-two' }, modelSelection: { reasoningEffort: 'max' } }
  const data = { sessionId: 'session-one', enabled: true }
  assert.equal((await call('GET')).body.enabled, false)
  assert.equal(section.text(one), '')
  assert.equal((await call('GET', { kind: 'guest' })).status, 403)
  assert.equal((await call('POST', { kind: 'anonymous', data })).status, 403)
  assert.equal((await call('POST', { address: '192.0.2.8', data })).status, 403)
  assert.equal((await call('POST', { type: 'text/plain', data })).status, 415)
  assert.equal((await call('GET')).body.enabled, false)

  assert.equal((await call('POST', { data })).body.enabled, true)
  assert.match(section.text(one), /遵守现有验收标准、授权范围和轮次控制/)
  assert.equal(variable(one), section.text(one))
  assert.equal(section.text(other), '')
  assert.equal(section.text({ ...one, modelSelection: { reasoningEffort: 'high' } }), '')

  const request = { agent: { session: one.session } }
  const unchanged = Object.freeze({ provider: 'test', model: 'test', maxTokens: 21 })
  assert.strictEqual(await requestHook(request, async () => unchanged), unchanged)
  assert.equal((await call('GET')).body.enabled, true)
  const lower = Object.freeze({ ...unchanged, reasoningEffort: 'high' })
  assert.strictEqual(await requestHook(request, async () => lower), lower)
  assert.equal((await call('GET')).body.enabled, false)
  assert.equal(section.text(one), '')
  assert.deepEqual(JSON.parse(readFileSync(join(home, 'unlimited-mode.json'), 'utf8')).sessions, {})
})
