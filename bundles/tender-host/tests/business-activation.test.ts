import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Context } from '../../../vendor/deepseek-harness/vendor/cordis/lib/index.js'
import { createScope } from '../../../vendor/deepseek-harness/packages/core/scope/lib/index.js'
import SystemPrompt from '../../../vendor/deepseek-harness/packages/core/system-prompt/lib/index.js'
import Tools, { defineTool } from '../../../vendor/deepseek-harness/packages/core/tools/lib/index.js'
import * as nativeRegistry from '../../../vendor/deepseek-harness/packages/core/tool-registry-native/lib/index.js'
import { PtcToolRegistry } from '../../../vendor/deepseek-harness/packages/core/tool-registry-ptc/lib/index.js'
import SessionData from '../../../vendor/deepseek-harness/packages/session/session-data-persisted/lib/index.js'
import SessionProjections from '../../../vendor/deepseek-harness/packages/session/session-projection/lib/index.js'
import { applyEntryPatches, parseEntryYaml } from '../../../vendor/deepseek-harness/vendor/include/lib/index.js'
import { createBusinessProject } from '../../../packages/business-projects/index.ts'
import { bindProjectSession, projectForBoundSession } from '../src/orchestration.ts'
import { businessProjectForAgent, registerBusinessActivation, withBusinessGoalBoundary } from '../src/business-activation.ts'
import { registerWorkbenchPrompt, registerKnowledgePrompt } from '../src/prompt.ts'
import { registerTools } from '../src/tools.ts'
import { WorkbenchRegistry } from '../../../packages/business-projects/workbench-registry.ts'
import { WORKFLOWS } from '../src/workflows.ts'

function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-business-activation-'))
  const project = createBusinessProject({ workspaceRootPath: cwd, projectId: 'explicit-bid', module: 'tender', name: 'Explicit bid', rootPath: cwd, workflowId: 'tender-main', createDirectory: false })
  const sessions = new Map<string, any>()
  const denied = new Map<string, string[]>()
  const agent = (id: string, parentSession?: string) => {
    const session = { id, header: { cwd, ...(parentSession ? { parentSession, origin: 'subagent' } : {}) } }
    sessions.set(id, session)
    return { id, session, ctx: {
      get: (name: string) => name === 'sessions' ? { get: (id: string) => sessions.get(id) } : undefined,
      tools: { restrict: ({ deny }: { deny: string[] }) => { denied.set(id, deny); return () => { denied.delete(id) } } },
    } }
  }
  return { cwd, project, agent, denied }
}

test('business prompt activates only the explicitly bound session and its actual descendant lineage', () => {
  const f = fixture()
  const ordinary = f.agent('ordinary')
  const parent = f.agent('project-parent')
  f.agent('worker', parent.id)
  const grandchild = f.agent('nested-worker', 'worker')
  const sections = new Map<string, any>()
  registerWorkbenchPrompt({ systemPrompt: { section: (entry) => sections.set(entry.name, entry) } })
  const render = sections.get('agent-pi:tender').text
  assert.equal(render({ agent: ordinary }), '')
  assert.equal(render({ agent: parent }), '')
  bindProjectSession(f.cwd, f.project, parent.id)
  assert.equal(render({ agent: ordinary }), '', 'sharing the workspace must not activate tender')
  assert.match(render({ agent: parent }), /tender_stage/)
  assert.match(render({ agent: grandchild }), /tender_stage/)
  assert.equal(businessProjectForAgent(f.agent('unrelated')), null)
  const cycle = f.agent('cycle-a', 'cycle-b')
  f.agent('cycle-b', 'cycle-a')
  assert.equal(businessProjectForAgent(cycle), null)
})

test('native tool scopes stay independent and explicit binding lifts only its business restriction', async () => {
  const f = fixture()
  const ordinary = f.agent('ordinary')
  const selected = f.agent('selected')
  const listeners = new Map<string, Function>()
  registerBusinessActivation({
    tools: { getAll: () => ['read', 'run_code', 'create_goal', 'tender_stage', 'tender_knowledge', 'tender_project', 'kb_search'].map((name) => ({ name })) },
    on: (event, listener) => listeners.set(event, listener),
  })
  for (const agent of [ordinary, selected]) listeners.get('agent/created')!({ agent })
  assert.deepEqual(f.denied.get(ordinary.id), ['tender_stage', 'tender_knowledge'])
  bindProjectSession(f.cwd, f.project, selected.id)
  const decision = { kind: 'enter', messages: [{ text: 'user message' }] }
  assert.equal(await listeners.get('agent/pre-step')!({ agent: selected }, () => decision), decision)
  assert.equal(f.denied.has(selected.id), false)
  assert.equal(f.denied.has(ordinary.id), true)
  listeners.get('agent/disposed')!({ agent: ordinary })
  assert.equal(f.denied.has(ordinary.id), false)
})

test('rc.1 native and PTC agents keep their own business and permission restrictions', async t => {
  const f = fixture()
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  await ctx.plugin(SessionData)
  await ctx.plugin(SessionProjections)
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(Tools)
  await ctx.plugin(nativeRegistry)
  for (const name of ['tender_project', 'tender_stage', 'tender_private']) {
    ctx.tools.register(defineTool({
      name, description: name, parameters: {},
      output: { schema: { type: 'string' }, render: (_, value) => [{ type: 'text', text: value }] },
      execute: () => name,
    }))
  }
  registerBusinessActivation(ctx)
  for (const mode of ['native', 'ptc']) {
    const session = f.agent(mode).session
    const agent = { id: mode, session, ctx }
    await ctx.plugin(Object.assign(inner => { agent.ctx = createScope(inner, agent).ctx }, { inject: ['tools', 'systemPrompt'] }))
    const ptc = mode === 'ptc' ? new PtcToolRegistry(agent.ctx, { name: 'run_code' }) : undefined
    ptc?.mountRoot()
    agent.ctx.tools.restrict({ deny: ['tender_private'] })
    const visible = () => (ptc ? ptc.bindings(agent) : agent.ctx.tools.getAll(agent)).map(tool => tool.name)
    await ctx.emit('agent/created', { agent })
    assert.deepEqual(visible(), ['tender_project'])
    await ctx.emit('agent-pi/business-activation-sync', { agent })
    assert.deepEqual(visible(), ['tender_project'])
    bindProjectSession(f.cwd, f.project, agent.id)
    await ctx.emit('agent-pi/business-activation-sync', { agent })
    assert.deepEqual(visible(), ['tender_project', 'tender_stage'])
    if (ptc) assert.deepEqual(agent.ctx.tools.getAll(agent).map(tool => tool.name), ['run_code'])
  }
})

test('official goal driver sees ordinary goals while bound projects cannot start a second continuation loop', () => {
  const f = fixture()
  const ordinary = f.agent('ordinary')
  const selected = f.agent('selected')
  const active = { phase: 'active', activation: 'armed' }
  const goals = { calls: 0, get() { this.calls += 1; return active }, disarm() { this.calls += 1 } }
  const original = { goals, get: (name: string) => name === 'workbench' ? {} : undefined, marker: 7, readMarker() { return this.marker } }
  const wrapped = withBusinessGoalBoundary(original)
  assert.equal(wrapped.goals.get(ordinary), active)
  bindProjectSession(f.cwd, f.project, selected.id)
  assert.equal(wrapped.goals.get(selected), undefined)
  assert.equal(goals.calls, 1)
  wrapped.goals.disarm(ordinary)
  assert.equal(goals.calls, 2)
  assert.equal(wrapped.readMarker(), 7)
  assert.equal(original.goals, goals)
  const inactive = withBusinessGoalBoundary({ goals, get: () => undefined })
  assert.equal(inactive.goals.get(selected), active, 'unloading the workbench restores the native goal lifecycle')
})

test('tools added by a domain plugin are restricted on the next ordinary step and cleaned on unload', () => {
  const f = fixture()
  const agent = f.agent('ordinary-hotload')
  const tools = ['tender_stage']
  const listeners = new Map<string, Function>()
  let dispose: () => void
  registerBusinessActivation({
    tools: { getAll: () => tools.map(name => ({ name })) },
    on: (event, listener) => listeners.set(event, listener),
    effect: install => { dispose = install() },
  })
  listeners.get('agent/created')!({ agent })
  tools.push('tender_knowledge')
  listeners.get('agent/pre-step')!({ agent })
  assert.deepEqual(f.denied.get(agent.id), tools)
  dispose!()
  assert.equal(f.denied.has(agent.id), false)
})

test('only explicit project create or bind activates the caller; listing and unknown actions do not', async () => {
  const f = fixture()
  const definitions = new Map<string, any>()
  registerTools({ tools: { register: (definition: any) => definitions.set(definition.name, definition) } }, (definition) => definition)
  const tool = definitions.get('tender_project')
  const agent = f.agent('explicit-user')
  await tool.execute({ action: 'list' }, { agent })
  assert.equal(projectForBoundSession(f.cwd, agent.id), null)
  await assert.rejects(tool.execute({ action: 'unknown' }, { agent }), /Unknown tender_project action/)
  assert.equal(projectForBoundSession(f.cwd, agent.id), null)
  await tool.execute({ action: 'bind', projectId: f.project.projectId }, { agent })
  assert.equal(projectForBoundSession(f.cwd, agent.id)?.projectId, f.project.projectId)
  const created = f.agent('create-user')
  await tool.execute({ action: 'create', projectId: 'new-business', name: 'New business' }, { agent: created })
  assert.equal(projectForBoundSession(f.cwd, created.id)?.projectId, 'new-business')
  assert.match(tool.description, /Never use this for an ordinary chat, coding task, or generic software project/)
})

test('product profile preserves native preset tools and routes only the goal driver through the business boundary', () => {
  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  const warnings: string[] = []
  const warn = (message: string) => warnings.push(message)
  const parse = parseEntryYaml
  const base = applyEntryPatches([], parse(readFileSync(new URL('../../../vendor/deepseek-harness/packages/bundle/base/cordis.patch.yml', import.meta.url), 'utf8')), warn).data
  const composed = applyEntryPatches(base, parse(patch), warn).data
  assert.deepEqual(warnings, [])
  assert.equal(composed.find(row => row.id === 'goal-round-driver')?.disabled, true)
  assert.deepEqual(composed.filter(row => row.name === 'dsh-tender-host/goal-round-driver'), [
    { id: 'agent-pi-goal-round-driver', name: 'dsh-tender-host/goal-round-driver' },
  ])
  for (const id of ['goal', 'command-goal', 'tool-goal', 'tool-todo']) {
    assert.deepEqual(composed.find(row => row.id === id), base.find(row => row.id === id))
  }
  assert.doesNotMatch(patch, /id: (?:goal|tool-goal|command-goal|plan-mode|tool-todo)\s+disabled: true/)
})

test('custom workbench prompts use user requirements and stop when the provider is removed', () => {
  const f = fixture()
  const workflow = { ...structuredClone(WORKFLOWS.delivery), module: 'inspection', id: 'inspection-main', controlProfile: undefined }
  const project = createBusinessProject({ workspaceRootPath: f.cwd, rootPath: f.cwd, createDirectory: false,
    module: workflow.module, projectId: 'custom', name: 'Custom', workflowId: workflow.id, workflowSnapshot: workflow })
  const agent = f.agent('custom-session')
  bindProjectSession(f.cwd, project, agent.id)
  const registry = new WorkbenchRegistry()
  const dispose = registry.registerModule({ owner: 'test/custom', workflow })
  const sections = new Map<string, any>()
  registerWorkbenchPrompt({ systemPrompt: { section: entry => sections.set(entry.name, entry) } }, registry)
  const render = sections.get('agent-pi:tender').text
  assert.match(render({ agent }), /user-configured workbench/)
  assert.doesNotMatch(render({ agent }), /DeepSeek Harness plus a construction/)
  dispose()
  assert.equal(render({ agent }), '')
})

test('knowledge plugin adds no policy or catalog when the user has selected no materials', () => {
  const previousRoot = process.env.AGENT_PI_KB_ROOT
  process.env.AGENT_PI_KB_ROOT = mkdtempSync(join(tmpdir(), 'ap-kb-prompt-'))
  try {
    const contexts = new Map<string, any>()
    registerKnowledgePrompt({ systemPrompt: { section() {}, context: entry => contexts.set(entry.name, entry) } })
    for (const entry of contexts.values()) assert.equal(entry.text({ agent: { session: { id: 'unselected' } } }), '')
  } finally {
    if (previousRoot === undefined) delete process.env.AGENT_PI_KB_ROOT
    else process.env.AGENT_PI_KB_ROOT = previousRoot
  }
})
