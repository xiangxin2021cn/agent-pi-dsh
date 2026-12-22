import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '../vendor/deepseek-harness/vendor/cordis/lib/index.js'
import SystemPrompt, { renderPrompt } from '../vendor/deepseek-harness/packages/core/system-prompt/lib/index.js'
import SessionProjectionRegistry from '../vendor/deepseek-harness/packages/session/session-projection/lib/index.js'
import { createUnpublishedSession, MemorySessionDataService } from '../vendor/deepseek-harness/packages/test-support/agent-loop-testkit/lib/index.js'
import { createScope } from '../vendor/deepseek-harness/packages/core/scope/lib/index.js'
import ToolsService from '../vendor/deepseek-harness/packages/core/tools/lib/index.js'
import { ToolStep } from '../vendor/deepseek-harness/packages/core/tools/lib/pipeline.js'
import * as nativeTools from '../vendor/deepseek-harness/packages/core/tool-registry-native/lib/index.js'
import { agentEvents, assembleContextFor } from '../vendor/deepseek-harness/packages/core/agent/lib/index.js'
import * as persona from '../vendor/deepseek-harness/packages/preset/persona/lib/index.js'
import * as router from '../vendor/dsh-router-standard/preset/router-bootstrap.mjs'
import { personaFor, sessionMode } from '../vendor/dsh-router-standard/preset/router-core.mjs'
import { registerPrompt } from '../bundles/tender-host/src/prompt.ts'

for (const preset of ['standard', 'router-standard']) {
  for (const afterToolCall of [false, true]) {
    test(`${preset} preserves one professional judgment section ${afterToolCall ? 'after' : 'before'} the first tool call`, async t => {
      const ctx = new Context()
      t.after(() => ctx.fiber.dispose())
      await ctx.plugin(MemorySessionDataService)
      await ctx.plugin(SessionProjectionRegistry)
      await ctx.plugin(SystemPrompt, {})
      await ctx.plugin(ToolsService)
      await ctx.plugin(nativeTools)
      ctx.provide('llm', {})
      const session = await createUnpublishedSession(ctx, { id: `${preset}-${afterToolCall}` })
      const message = { id: 'request', source: { kind: 'user' }, content: [{ type: 'text', text: '修复这个故障' }] }
      if (afterToolCall) session.append('user/message', message, { surfaceOp: 'append' })
      if (afterToolCall) session.append('tool/call', { turn: 1, step: 1, callId: 'first-call', name: 'read', arguments: '{}' })
      const agent = { session, options: { model: 'deepseek-v4-flash' } }
      let presetScope, scope
      const parent = {}
      await ctx.plugin(Object.assign(inner => {
        presetScope = createScope(inner, parent)
        scope = createScope(inner, agent, { parent })
        agent.ctx = scope.ctx
      }, { inject: ['systemPrompt', 'tools', 'llm'] }))
      await presetScope.ctx.plugin(persona, { prefix: 'You are a helpful software engineer assistant.' })
      if (preset === 'router-standard') await presetScope.ctx.plugin(router, {})
      const app = await ctx.plugin(Object.assign(inner => registerPrompt(inner, value => value), { inject: ['systemPrompt'] }))
      for (const name of ['read', 'edit', 'glob', 'grep', 'bash', 'extra', 'denied']) {
        presetScope.ctx.tools.register({
          name, description: name, parameters: { type: 'object', properties: {} },
          output: { schema: { type: 'string' }, render: () => [] }, execute: () => '',
        })
      }
      scope.ctx.tools.restrict({ deny: ['denied'] })
      const bus = agentEvents(ctx, agent)
      bus.emit('agent/inbox/claimed', { message, turn: 1 })
      const toolStep = ToolStep.capture(ctx.tools, agent)
      const assemble = () => ctx.systemPrompt.assemble({ ...assembleContextFor(agent), toolStep })
      const assembly = await assemble()
      assert.equal(assembly.tools.some(tool => tool.name === 'bash'), true)
      assert.equal(assembly.tools.some(tool => tool.name === 'denied'), false)
      assert.deepEqual(assembly.tools.map(t => t.name).sort(), toolStep.declarations.map(t => t.name).sort())
      await bus.waterfall('agent/pre-step', { messages: [message], turn: 1, step: 1 }, async () => ({ kind: 'enter', messages: [message] }))
      assert.equal(ctx.tools.getAll(agent).some(tool => tool.name === 'extra'), true)
      assert.equal(ctx.tools.getAll(agent).some(tool => tool.name === 'denied'), false)
      if (!afterToolCall) session.append('user/message', message, { surfaceOp: 'append' })
      const prompt = renderPrompt(assembly)
      assert.equal(assembly.sections.filter(section => section.name === 'agent-pi:professional-judgment').length, 1)
      assert.equal(assembly.contexts.filter(section => section.name === 'agent-pi:professional-judgment').length, 0)
      assert.equal(prompt.split('Professional judgment:').length - 1, 1)
      assert.match(prompt, /Model training memory and common practice are leads, not verified project evidence/)
      assert.match(prompt, /do not mechanically label every sentence or append a rules self-check unless the user requests it/)
      assert.match(prompt, /You are an AI agent powered by DeepSeek Harness/)
      if (preset === 'router-standard') {
        assert.equal(assembly.sections.find(section => section.name === 'router-persona').text, personaFor(sessionMode(agent.session), agent.options.model))
        assert.deepEqual(assembly.contexts, [], 'the actual router clears dynamic contexts')
        assert.equal(assembly.tools.some(tool => tool.name === 'extra'), afterToolCall, 'the application policy must not alter router promotion')
      } else {
        assert.equal(assembly.sections.find(section => section.name === 'deployment:persona-prefix').text, 'You are a helpful software engineer assistant.')
        assert.equal(assembly.tools.some(tool => tool.name === 'extra'), true)
      }
      await app.dispose()
      const unmounted = await assemble()
      assert.equal(unmounted.sections.some(section => section.name === 'agent-pi:professional-judgment'), false)
      assert.match(renderPrompt(unmounted), /helpful software engineer assistant/)
    })
  }
}

test('rc.4 snapshots keep first-step routing local to the agent and lift only the router restriction', async t => {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolsService)
  await ctx.plugin(nativeTools)
  ctx.provide('llm', {})
  const preset = {}
  let parent
  await ctx.plugin(Object.assign(inner => {
    parent = createScope(inner, preset)
  }, { inject: ['systemPrompt', 'tools', 'llm'] }))
  const plugin = await parent.ctx.plugin(router, {})
  for (const name of ['read', 'edit', 'bash', 'extra', 'restricted']) {
    parent.ctx.tools.register({
      name, description: name, parameters: { type: 'object', properties: {} },
      output: { schema: { type: 'string' }, render: () => [] }, execute: () => '',
    })
  }
  async function sessionAgent(id) {
    const session = await createUnpublishedSession(ctx, { id })
    const agent = { session, options: { model: 'deepseek-flash' } }
    agent.ctx = createScope(parent.ctx, agent, { parent: preset }).ctx
    agent.ctx.tools.restrict({ deny: ['restricted'] })
    const bus = agentEvents(ctx, agent)
    const message = { id: id + '-1', source: { kind: 'user' }, content: [{ type: 'text', text: '修复这个故障' }] }
    return {
      agent, session, bus,
      claim: () => bus.emit('agent/inbox/claimed', { message, turn: 1 }),
      capture: () => ToolStep.capture(ctx.tools, agent),
      preStep: () => bus.waterfall('agent/pre-step', { messages: [message], turn: 1, step: 1 }, async () => ({ kind: 'enter', messages: [message] })),
    }
  }
  const a = await sessionAgent('router-a')
  const b = await sessionAgent('router-b')
  const names = step => step.declarations.map(t => t.name)
  a.claim()
  const initial = a.capture()
  assert(!names(initial).includes('extra'))
  assert(names(initial).includes('read'))
  assert(names(b.capture()).includes('extra'))
  b.claim()
  await a.preStep()
  assert(!names(initial).includes('extra'))
  assert(!names(b.capture()).includes('extra'))
  a.session.append('tool/call', { turn: 1, step: 1, callId: 'first-call', name: 'read', arguments: '{}' })
  a.claim()
  assert(names(a.capture()).includes('extra'))
  assert(!names(a.capture()).includes('restricted'))
  b.bus.emit('agent/error', { turn: 1, step: 1, error: new Error('synthetic cancellation') })
  assert(names(b.capture()).includes('extra'))
  b.claim()
  assert(!names(b.capture()).includes('extra'))
  await plugin.dispose()
  assert(names(b.capture()).includes('extra'))
  assert(!names(b.capture()).includes('restricted'))
})
