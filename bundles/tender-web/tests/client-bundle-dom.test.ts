import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../..')
const dsh = join(root, 'vendor', 'deepseek-harness')
const pnpm = join(dsh, 'node_modules', '.pnpm')

function requirePnpmPackage(name: string, entry = '') {
  if (name === 'react') return requirePnpmPackage('react-dom', '../react')
  const folder = readdirSync(pnpm).find((entry) => entry === name || entry.startsWith(name + '@'))
  if (!folder) throw new Error(`Missing ${name} under the DSH pnpm store`)
  const packagePath = join(pnpm, folder, 'node_modules', name, entry)
  return createRequire(import.meta.url)(packagePath)
}

test('generated client keeps DSH as main executor, retires Codex history, and renders the session file rail in a real React DOM', async () => {
  const { JSDOM } = requirePnpmPackage('jsdom')
  const React = requirePnpmPackage('react')
  const { act } = React
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', {
    url: 'http://127.0.0.1/',
  })

  const workflow = { id: 'tender-main', module: 'tender', labelZh: '投标全流程', setupStageId: 'project-setup', stages: [{ id: 'project-setup', labelZh: '项目资料登记', hintZh: '登记资料', prompt: '', skillSlugs: [] }] }
  const requirement = {
    id: 'req-user-1', projectId: 'p1', module: 'tender', stageId: 'project-setup', sessionId: 'session-1',
    text: '只修改重大风险结论，不要重做已完成的招标文件解析。', status: 'active',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  }
  const professionalTask = {
    sessionId:'review-session',revision:30,brief:{objective:'按实际资料核验当前阶段',formats:[],basis:{standards:[{name:'已有规范',evidenceId:'e1'}]}},
    questions:[],plan:[{id:'old-plan',title:'已有计划',status:'done',dependsOn:[]}],coverage:[],evidence:[],findings:[],deliverables:[{id:'old-report',path:'outputs/分析报告.md',status:'reviewed'}],
  }
  const taskBinding={cwd:'C:/workspace',projectId:'bound-project',moduleId:'report',stageId:'review',approvalGate:true,canApprove:false,waitingHuman:false,approvalReason:'请先完成阶段资料。'}
  const taskExecution={phase:'needs_review',reason:'范本版本待核对，保留原主会话。',rootSessionId:'review-session',stageId:'review',attempt:{id:'actual-host-attempt',status:'dispatched'},context:{fingerprint:'e'.repeat(64),knowledgeCount:1,templateCount:1,skillCount:2,policyState:'captured'},usage:{rounds:4,tokens:12000,elapsedMs:90000,unknownTokens:false},limits:{maxRounds:64,maxTokens:500000,maxElapsedMs:7200000,maxNoProgress:3},noProgress:1,pendingToolCount:1,unsettledChildCount:0}
  let taskGuideEnabled=false
  const workbenchSnapshot = {
    cwd: 'C:\\workspace',
    knowledge: {},
    modules: [{ id: 'tender', labelZh: '投标工作台', builtin: true, disabled: false }],
    workflows: [workflow],
    projects: [{
      project: { schemaVersion: 1, module: 'tender', projectId: 'p1', name: '测试投标', rootPath: 'C:\\workspace', workflowId: 'tender-main', inputPaths: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      workflow, stage: null, stages: {}, currentStageId: 'project-setup', evidence: null, outputs: [], restores: [],
      execution: {
        sessionId: 'session-1', runId: 'run-1', projectId: 'p1', module: 'tender', stageId: 'project-setup', revision: 2,
        status: 'working', objective: '登记并核验投标资料', currentBatch: '资料齐套检查',
        plan: [{ id: 'files', title: '核对已登记资料', status: 'in_progress' }], assignments: [], blocker: { type: 'none' },
        nextAction: '完成资料齐套后进入招标文件解析', contentDigest: 'digest', createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(), heartbeatAt: new Date().toISOString(),
      },
      userRequirements: [requirement],
      workSurface: { mode: 'shadow', defaultNavigator: false, pageIndex: { ready: 1, fallback: 0, notEligible: 1 }, coverage: { initialized: true, ready: false, missingDomains: [], unreadDomains: ['commercial-contract'], evidenceGaps: [], conclusionGaps: [], sourceTreeHashes: { volume: 'abc' } }, evidence: { claimCount: 2, surfaces: ['document', 'table'] }, telemetry: { eventCount: 3, last: null } },
      citationAudit: { schemaVersion: 1, projectId: 'p1', module: 'tender', generatedAt: new Date().toISOString(), checkedFiles: 1, totalCitations: 2, kbCitations: 0, srcCitations: 1, evidenceCitations: 1, orphans: [] },
    }],
    inspectedAt: new Date().toISOString(),
  }

  const promptTexts: string[] = []
  const fetchCalls: Array<{ url: string; action?: string; text?: string; transactionId?: string; files?: unknown[]; sessionId?: string; module?: string; projectId?: string; stageId?: string; key?: string; limits?: Record<string, number> }> = []
  const sessionSnapshot = {
    sessionId: 'session-1', blank: true, running: false, queue: [],
    pendingSubmissions: [] as Array<{ requestId: string; time: number; text: string; images: unknown[] }>,
    nodes: [] as Array<{ kind: string; seq: number; content: Array<{ type: string; text: string }> }>,
    subagent: null, removed: false, openState: 'open', openError: null, hasMore: false,
    loadingOlder: false, promptError: null, lastAgentError: null, promptAttempted: false,
    awaitingFirstTurn: false,
  }
  const sessionListeners = new Set<() => void>()
  const attachmentInputListeners = new Set<() => void>()
  const attachmentInput = { draft: '请读取新增报销单并再做一份。', phase: 'plain', imageIds: [] as string[], draftRev: 0 }
  const attachmentInputStore = {
    getSnapshot: () => attachmentInput,
    subscribe: (listener: () => void) => {
      attachmentInputListeners.add(listener)
      return () => attachmentInputListeners.delete(listener)
    },
    set(next: typeof attachmentInput) {
      Object.assign(attachmentInput, next)
      attachmentInputListeners.forEach((listener) => listener())
    },
  }
  const presetSelectCalls: Array<{ sessionId: string; preset: string }> = []
  const sessionCreateCalls: Array<{ cwd?: string; agentPreset?: string }> = []
  const openedSessionIds: string[] = []
  const sessionFace = {
    getSnapshot: () => sessionSnapshot,
    subscribe: (listener: () => void) => {
      sessionListeners.add(listener)
      return () => sessionListeners.delete(listener)
    },
    prompt: async (blocks: Array<{ type: string; text?: string }>) => {
      promptTexts.push(blocks.map((block) => block.text || '').join(''))
      sessionSnapshot.blank = false
      sessionSnapshot.promptAttempted = true
      return { ok: true }
    },
  }
  const sessionService = {
    scope: (sessionId: string) => ({ sessionId }),
    sessionOf: () => sessionFace,
    binding: () => ({ session: sessionFace }),
    refresh: async () => {},
    open: (sessionId: string) => { openedSessionIds.push(sessionId) },
    list: {
      getSnapshot: () => ({ byId: { 'session-1': { id: 'session-1', retainedBy: { mainView: 1 }, cwd: 'C:/workspace', blank: sessionSnapshot.blank } } }),
      subscribe: () => () => {},
    },
  }
  const alternateSessions: Record<string, { id: string; retainedBy: { mainView: number }; cwd: string; blank: boolean }> = {}

  const globals = {
    window: dom.window,
    document: dom.window.document,
    MutationObserver: dom.window.MutationObserver,
    CustomEvent: dom.window.CustomEvent,
    Event: dom.window.Event,
    MouseEvent: dom.window.MouseEvent,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    NodeFilter: dom.window.NodeFilter,
    localStorage: dom.window.localStorage,
    sessionStorage: dom.window.sessionStorage,
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      const request = init && typeof init.body === 'string'
        ? JSON.parse(init.body) as { action?: string; text?: string; sessionId?: string; transactionId?: string; files?: unknown[]; module?: string; projectId?: string; stageId?: string; key?: string; limits?: Record<string, number> }
        : {}
      fetchCalls.push({ url, ...request })
      let body: unknown = { files: [], outputFiles: [] }
      if (url.includes('/api/agent-pi/capabilities')) body = { workbench: true, knowledge: true, taskGuide:taskGuideEnabled }
      else if (url.includes('/api/agent-pi/engineering/drawing-model')) body = { files: ['工程图.dxf'], truncated: false }
      else if (url.includes('/api/agent-pi/engineering')) body = {runs:[],providers:[],project:{id:'isolated-engineering',objects:[],sources:[],ruleAdoptions:[],quantities:[],coverage:[]}}
      else if (url.includes('/api/agent-pi/professional-task')) body = {task:structuredClone(professionalTask),binding:taskBinding,execution:structuredClone(taskExecution),capabilities:[],audit:{}}
      else if (url.includes('/api/agent-pi/workbench')) body = {
        ...workbenchSnapshot,
        projects: workbenchSnapshot.projects.map((item) => ({
          ...item,
          userRequirements: [{ ...requirement }],
        })),
      }
      else if (url.includes('/api/agent-pi/modules')) {
        body = { modules: [
          { id: 'tender', labelZh: '投标工作台', builtin: true, disabled: false, workflow },
          { id: 'delivery', labelZh: '项目实施控制', builtin: true, disabled: false },
          { id: 'investment', labelZh: '资源投资研究', builtin: true, disabled: false },
        ] }
      } else if (url.includes('/api/agent-pi/skills')) {
        const lifecycle = { slug: 'checked-method', versions: [{ versionId: 'a'.repeat(64), status: 'candidate' }], validations: [] }
        body = request.action === 'read' ? { lifecycle, version: { slug: 'checked-method', versionId: 'a'.repeat(64), markdown: '---\nname: checked-method\n---\nVerify real inputs.', sourceTaskId: 'independent-source-session', sourceArtifact: { path: 'accepted.md' }, applicability: ['Matching fixed cases'], failureModes: ['Different inputs need review'] }, sourceReady: false, sourceReason: '来源尚未验收' }
          : { skills: [{ slug: 'legacy-method', validationStatus: 'legacy_unvalidated' }], lifecycles: [lifecycle] }
      }
      else if (url.includes('/api/agent-pi/kb')) body = request.action === 'versions'
        ? { versions: [{ versionId: 'b'.repeat(64), createdAt: '2026-02-06T00:00:00.000Z', originalHash: 'c'.repeat(64), manuscriptHash: 'd'.repeat(64) }] }
        : { root: 'C:/kb', entries: [{ slug: 'time-standard', name: '工期规范', category: 'standards', parseStatus: 'ready', sourceKind: 'original', versionId: 'b'.repeat(64), sizeBytes: 99, regions: ['CN'], validFrom: '2026-02-06' }], folders: [], entryCount: 1, selectedSlugs: [], mineru: { configured: false } }
      else if (url.includes('/api/agent-pi/projects/restore')) body = { restored: [], skipped: [] }
      else if (url.includes('/api/agent-pi/stage') && request.action === 'review_stage_gaps') body = { gaps: ['报价表尚未解析'], fingerprint: 'snapshot-1' }
      else if (url.includes('/api/agent-pi/stage') && request.action === 'complete') {
        body = {
          draft: '【专业项目启动】请依据已登记资料完成项目对齐并继续当前阶段。',
          dispatch: { stageId: 'project-setup', key: 'project-setup|running|||' },
        }
      } else if (url.includes('/api/agent-pi/stage') && ['runtime_dispatch', 'runtime_status'].includes(request.action || '')) {
        body = { runtime: { phase: 'waiting', reason: '实际父会话仍在执行，不重复派发。', cost: 'unknown', run: { sessionId: request.sessionId || 'session-1', stageId: 'project-setup', paused: false, limits: { maxRounds: 64, maxTokens: 500000, maxElapsedMs: 7200000, maxNoProgress: 3 }, usage: { rounds: 0, tokens: 0, elapsedMs: 0, knownCostUsd: 0, unknownTokens: false, unknownCost: true }, noProgress: 0, submissions: [], currentAttemptId: 'host-attempt-1' }, attempt: { id: 'host-attempt-1', key: 'project-setup|running|||', stageId: 'project-setup', status: 'dispatched', messageId: 'host-message-1', children: {} } } }
      } else if (url.includes('/api/agent-pi/stage') && request.action === 'record_requirement') {
        body = { requirement }
      } else if (url.includes('/api/agent-pi/stage') && request.action === 'satisfy_requirement') {
        requirement.status = 'implemented'
        body = { requirement }
      } else if (url.includes('/api/agent-pi/stage') && request.action === 'accept_requirement') {
        requirement.status = 'accepted'
        body = { requirement }
      } else if (url.includes('/api/agent-pi/llm/vision/read') && request.action === 'commit') {
        body = { committed: true, sessionId: request.sessionId, transactionId: request.transactionId }
      } else if (url.includes('/api/agent-pi/llm/vision/read') && request.action === 'cancel') {
        body = { cleared: true, sessionId: request.sessionId, transactionId: request.transactionId }
      } else if (url.includes('/api/agent-pi/llm/vision/read')) {
        body = { stored: true, sessionId: request.sessionId, transactionId: request.transactionId }
      }
      return { ok: true, statusText: '', json: async () => body }
    },
    requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(callback, 0),
    cancelAnimationFrame: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
    setInterval: () => 0,
    clearInterval: () => {},
    IS_REACT_ACT_ENVIRONMENT: true,
  }
  dom.window.confirm = () => true
  ;(dom.window.HTMLElement.prototype as unknown as { attachEvent: () => void; detachEvent: () => void }).attachEvent = () => {}
  ;(dom.window.HTMLElement.prototype as unknown as { attachEvent: () => void; detachEvent: () => void }).detachEvent = () => {}
  const previous = new Map<string, PropertyDescriptor | undefined>()
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  const ReactDOM = requirePnpmPackage('react-dom')
  const { createRoot } = requirePnpmPackage('react-dom', 'client.js')

  let rootView: ReturnType<typeof createRoot> | undefined
  const disposers: Array<() => void> = []
  try {
    let factory: ((require: (id: string) => unknown) => Record<string, unknown>) | undefined
    ;(dom.window as typeof dom.window & { __ModuleLoader__: unknown }).__ModuleLoader__ = {
      load(definition: { factory: typeof factory }) { factory = definition.factory },
    }
    const retiredCalls: string[] = []
    const retired = (name: string) => async () => { retiredCalls.push(name); throw new Error('Retired Codex execution UI invoked') }
    ;(dom.window as typeof dom.window & { agentPiDesktop: unknown }).agentPiDesktop = {
      codexAuthStatus: retired('authStatus'), codexAuthLogin: retired('login'), codexAuthLogout: retired('logout'),
      codexSetDefaultModel: retired('model'), codexSetDefaultReasoningEffort: retired('effort'),
      codexExecutionSubmit: retired('submit'), codexExecutionReply: retired('reply'), codexExecutionInterrupt: retired('interrupt'),
      onCodexExecution: () => { retiredCalls.push('execution subscription'); return () => {} },
      codexHistoryStatus: retired('history'),
      compactionFallbackStatus: async () => ({ enabled: true }),
      setCompactionFallback: async (enabled: boolean) => ({ enabled, restartRequired: false }),
    }

    const builtClient = readFileSync(join(root, 'bundles', 'tender-web', 'lib', 'client.js'), 'utf8')
    assert.doesNotMatch(builtClient, /data-agent-pi-codex-history|Codex 历史|Codex history|codexHistoryStatus/)
    Function(builtClient)()
    assert.equal(typeof factory, 'function', 'DSH module loader did not receive the client factory')
    const client = factory!((id) => {
      if (id === 'react') return React
      if (id === 'react-dom') return ReactDOM
      throw new Error(`Unexpected client dependency: ${id}`)
    }) as { apply(ctx: unknown): void }

    const registered = new Map<string, unknown>()
    let activePanelId: string | null = 'plugins'
    const panelListeners = new Set<() => void>()
    const layout = {
      panelInfo: {
        getSnapshot: () => ({ activePanelId }),
        subscribe(listener: () => void) { panelListeners.add(listener); return () => panelListeners.delete(listener) },
      },
      selectPanel(id: string | null) {
        if (id === activePanelId) return
        activePanelId = id
        for (const notify of panelListeners) notify()
      },
    }
    client.apply({
      on() { return () => {} },
      effect(install: () => (() => void)) { disposers.push(install()) },
      inject(deps: unknown, callback: (scope: object) => void) {
        const names = Array.isArray(deps) ? deps : [deps]
        if (names.includes('layout')) {
          callback({ layout, on: (_event: string, dispose: () => void) => disposers.push(dispose) })
          return
        }
        if (names.some(name => !['sessions', 'conversation', 'uiWorkspace'].includes(String(name)))) return
        const scope: Record<string, unknown> = { slots: this.slots, on: this.on.bind(this), uiWorkspace: { openSession: (id) => openedSessionIds.push(id) } }
        if (names.includes('sessions')) scope.sessions = sessionService
        if (names.includes('conversation')) {
          scope.conversation = { input: { for: () => ({ state: attachmentInputStore }) } }
        }
        callback(scope)
      },
      slots: {
        inject(_name: string, callback: () => unknown) { const dispose = callback(); if (typeof dispose === 'function') disposers.push(dispose as () => void) },
        entries(name: string) { return name==='conversation.session' ? [{options:{},store:{},inject:()=>({openView(){}})}] : [] },
        subscribe() { return () => {} },
        register(definition: { id?: string; name: string }, component: unknown) {
          registered.set(definition.id || definition.name, ['agent-pi-composer-tools', 'agent-pi-attachments'].includes(definition.id || '') ? (props) => React.createElement(component, { useSessions: select => select({ byId: { [props.sessionId]: { id: props.sessionId, retainedBy: { mainView: 1 }, cwd: 'C:/workspace' } } }), ...props }) : component)
          return ()=>{}
        },
      },
      remote: {
        agentPresets: {
          select: async (sessionId: string, preset: string) => {
            presetSelectCalls.push({ sessionId, preset })
            return { ok: true, value: preset }
          },
        },
        session: {
          create: async (request: { cwd?: string; agentPreset?: string }) => {
            sessionCreateCalls.push(request)
            return { ok: true, value: { sessionId: 'session-create-mode', agentPreset: request.agentPreset } }
          },
        },
      },
    })

    const RuntimeSettings = registered.get('agent-pi-runtime')
    assert.equal(registered.has('agent-pi-codex'), false)
    assert.equal(typeof RuntimeSettings, 'function')
    const mount = dom.window.document.getElementById('root')!
    rootView = createRoot(mount)
    const sidebar = dom.window.document.createElement('div')
    sidebar.dataset.slot = 'sidebar'
    sidebar.innerHTML = '<div><div><button class="test_toggle">Toggle</button></div><button>New</button><div><div data-slot="sidebar.workspaces"></div></div><div><div data-slot="sidebar.settings"></div></div></div>'
    dom.window.document.body.appendChild(sidebar)
    const StudioCredit = registered.get('agent-pi-studio')
    for (const wide of [true, false, true]) {
      await act(async () => { rootView!.render(React.createElement(StudioCredit, { wide })) })
      const credit = sidebar.querySelector('#ap-mount-studio [data-ap-place]')!
      assert.ok(credit, 'Sidebar content must be owned by its React portal')
      assert.equal(credit.textContent?.includes('Always π AI studio'), wide)
    }
    await act(async () => { rootView!.render(React.createElement(registered.get('tender-workbench-nav'), { wide: true })) })
    const workbenchButton = sidebar.querySelector<HTMLButtonElement>('#ap-mount-wb button')!
    for (const panel of ['plugins', 'plugins', 'schedules']) {
      await act(async () => { workbenchButton.click() })
      assert.equal(activePanelId, null)
      assert.equal(workbenchButton.getAttribute('aria-pressed'), 'true')
      await act(async () => { layout.selectPanel(panel) })
      assert.equal(workbenchButton.getAttribute('aria-pressed'), 'false')
      assert.equal(dom.window.sessionStorage.getItem('ap-wb-open'), '0')
      assert.equal(activePanelId, panel)
    }
    await act(async () => rootView!.unmount())
    assert.equal(sidebar.querySelector('#ap-mount-studio')?.children.length, 0)
    sidebar.remove()
    rootView = createRoot(mount)
    await act(async () => {
      rootView!.render(React.createElement(RuntimeSettings))
      await new Promise((resolveTick) => setTimeout(resolveTick, 0))
    })

    assert.match(mount.textContent || '', /DSH 运行设置/)
    assert.match(mount.textContent || '', /对话自动压缩/)
    assert.equal(mount.querySelector('#ap-codex-default-model'), null)
    assert.equal(mount.querySelector('#ap-codex-default-reasoning'), null)
    assert.doesNotMatch(mount.textContent || '', /使用 ChatGPT 登录/)
    const compactionSwitch = mount.querySelector('[role="switch"][aria-label="DeepSeek 摘要兜底"]')!
    assert.ok(compactionSwitch)
    await act(async () => {
      compactionSwitch.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
      await new Promise(resolveTick => setTimeout(resolveTick, 0))
    })
    assert.equal(compactionSwitch.getAttribute('aria-checked'), 'false')
    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    const DshComposerTools = registered.get('agent-pi-composer-tools')
    dom.window.localStorage.setItem('agent-pi:main-engine:effort-ui', 'codex')
    await act(async () => {
      rootView!.render(React.createElement(DshComposerTools, { sessionId: 'effort-ui', input: { draft: 'DSH task' }, inputActions: { submit() {} } }))
      await new Promise(resolveTick => setTimeout(resolveTick, 0))
    })
    assert.equal(mount.querySelector('[aria-label="选择 Codex 主执行"]'), null)
    const composerButtons = Array.from(mount.querySelectorAll('button'))
    assert.equal(composerButtons.some(button => button.textContent?.trim() === 'DSH / Codex'), false, 'the retired DSH / Codex button must not render')
    assert.equal(composerButtons.some(button => /Codex/i.test([button.textContent, button.getAttribute('aria-label'), button.getAttribute('title')].join(' '))), false, 'the composer exposes no Codex execution switch or model control')
    assert.ok(mount.querySelector('[aria-label="专业深度"]'), 'retiring the executor keeps the professional-depth control')
    assert.equal(mount.querySelector('[aria-label="本次 Codex 模型"]'), null)
    assert.equal(dom.window.localStorage.getItem('agent-pi:main-engine:effort-ui'), 'codex')
    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    assert.equal(registered.has('agent-pi-codex-main'), false)
    assert.deepEqual(retiredCalls, [])
    const AttachmentDock = registered.get('agent-pi-attachments')
    const CreateOverlay = registered.get('tender-create')
    assert.equal(typeof AttachmentDock, 'function')
    assert.equal(typeof CreateOverlay, 'function')
    const blankSession = {
      sessionId: 'session-1', blank: true, running: false, queue: [], pendingSubmissions: [],
    }
    const blankSessions = { byId: { 'session-1': { id: 'session-1', retainedBy: { mainView: 1 }, cwd: 'C:/workspace', blank: true } } }
    await act(async () => {
      rootView!.render(React.createElement(React.Fragment, null,
        React.createElement(AttachmentDock, {
          sessionId: 'session-1', session: blankSession, input: { draft: '' },
          useSessions: (selector: (state: typeof blankSessions) => unknown) => selector(blankSessions),
        }),
        React.createElement(CreateOverlay, {
          sessionId: 'session-1',
          useSessions: (selector: (state: typeof blankSessions) => unknown) => selector(blankSessions),
        }),
      ))
      await new Promise((resolveTick) => setTimeout(resolveTick, 0))
    })
    assert.equal(mount.querySelector('.ap-project-starter'), null)
    assert.doesNotMatch(mount.textContent || '', /新建专业工作台项目|投标项目|项管项目|投资项目/)
    assert.equal(fetchCalls.some((call) => call.url.includes('/api/agent-pi/stage') || call.url.includes('/api/agent-pi/projects')), false)
    await act(async () => {
      dom.window.dispatchEvent(new dom.window.CustomEvent('agent-pi-open-create', {
        detail: { cwd: 'C:/workspace', module: 'tender', mode: 'create', source: 'workbench' },
      }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 0))
    })
    assert.match(mount.textContent || '', /新建.*投标.*项目/)

    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    dom.window.localStorage.setItem('ap-wb-session-binding:session-1', JSON.stringify({
      sessionId: 'session-1', cwd: 'C:/workspace', module: 'tender', projectId: 'p1',
    }))
    let originalSubmitCalls = 0
    const inputActions = { submit: () => { originalSubmitCalls += 1 } }
    await act(async () => {
      rootView!.render(React.createElement(AttachmentDock, {
        sessionId: 'session-1', session: { ...blankSession, blank: false },
        input: { draft: '只修改重大风险结论，不要重做已完成的招标文件解析。' },
        inputActions,
        useSessions: (selector: (state: typeof blankSessions) => unknown) => selector(blankSessions),
      }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 0))
    })
    await act(async () => {
      inputActions.submit()
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(originalSubmitCalls, 1)
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 0, 'submit wrapping must not alter the native composer lifecycle')
    await act(async () => {
      sessionSnapshot.nodes.push({
        kind: 'user', seq: 1,
        content: [{ type: 'text', text: '只修改重大风险结论，不要重做已完成的招标文件解析。' }],
      })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 1, 'the bound session observer must record the confirmed user message once')
    assert.equal(fetchCalls.find((call) => call.action === 'record_requirement')?.text, '只修改重大风险结论，不要重做已完成的招标文件解析。')
    await act(async () => {
      sessionSnapshot.pendingSubmissions.push({
        requestId: 'rpc-2', time: Date.now(), text: '新增要求：只抽查受影响的合规项。', images: [],
      })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 2)
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').at(-1)?.text, '新增要求：只抽查受影响的合规项。')
    await act(async () => {
      sessionSnapshot.pendingSubmissions.push({
        requestId: 'rpc-status', time: Date.now(), text: '进度如何？', images: [],
      })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 2, 'status questions must not become blocking project requirements')
    await act(async () => {
      sessionSnapshot.pendingSubmissions.push({
        requestId: 'rpc-product', time: Date.now(),
        text: '【用户要求账本 — 优先级高于默认工作台写法】\n【阶段切换 — 请在本项目主会话继续】', images: [],
      })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 2, 'product-generated stage prompts must never re-enter the user-requirement ledger')
    await act(async () => {
      sessionSnapshot.pendingSubmissions.push({
        requestId: 'rpc-execution-alignment', time: Date.now(),
        text: '【执行账本对齐 — 请在本项目主会话继续】\n只处理执行态与事实态差异。', images: [],
      })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 2, 'execution-ledger alignment prompts must never become user requirements')
    await act(async () => {
      sessionSnapshot.pendingSubmissions.push({
        requestId: 'rpc-closeout', time: Date.now(),
        text: '【用户验收口径已确认 — 只做硬门禁收口】\n不得恢复旧软门禁。', images: [],
      })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 2, 'product-generated acceptance closeout must never re-enter the user-requirement ledger')
    await act(async () => {
      sessionSnapshot.pendingSubmissions.push({
        requestId: 'rpc-stage-closeout', time: Date.now(),
        text: '【阶段已收口 — 盘面复核】\n不要再次调用 complete_stage，必须等待用户再次点击继续推进。', images: [],
      })
      sessionSnapshot.pendingSubmissions.push({
        requestId: 'rpc-pricing-diligence', time: Date.now(),
        text: '【补齐组价当地情报 — 请在本项目主会话继续】\n必须读取供应商资料。', images: [],
      })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 2, 'internal closeout and pricing prompts must never self-trigger as user requirements')
    await act(async () => {
      sessionSnapshot.pendingSubmissions.push({
        requestId: 'rpc-repeat', time: Date.now(),
        text: '只修改重大风险结论，不要重做已完成的招标文件解析。', images: [],
      })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'record_requirement').length, 3, 'a later explicit repeat of the same instruction must reach the project again')

    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    const FilesRail = registered.get('tender-files')
    assert.equal(typeof FilesRail, 'function')
    const sessions = { byId: { 'session-1': { id: 'session-1', retainedBy: { mainView: 1 }, cwd: 'C:\\workspace' } } }
    await act(async () => {
      rootView!.render(React.createElement(FilesRail, {
        sessionId: 'session-1',
        useSessions: (selector: (state: typeof sessions) => unknown) => selector(sessions),
      }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 0))
    })
    assert.ok(mount.querySelector('.ap-files-dock'), 'right-side files rail did not render for an active session')
    assert.match(mount.textContent || '', /资源文件/)
    assert.ok(mount.querySelector('.ap-files button[title="上传文件到对话"]'), 'workspace document import must remain available in the files rail')
    assert.ok(mount.querySelector('.ap-files input[type="file"]'), 'workspace document import must retain its file picker')

    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    const ComposerTools = registered.get('agent-pi-composer-tools')
    assert.equal(typeof ComposerTools, 'function')
    let attachmentSubmitCalls = 0
    const attachmentActions = {
      setDraft: (text: string) => {
        attachmentInputStore.set({ ...attachmentInput, draft: text, draftRev: attachmentInput.draftRev + 1 })
      },
      submit: () => {
        attachmentSubmitCalls += 1
        attachmentInputStore.set({ ...attachmentInput, phase: 'submitting' })
      },
    }
    await act(async () => {
      rootView!.render(React.createElement('div', { 'data-composer-card': '' },
        React.createElement('div', { 'data-composer-input': '', contentEditable: true }),
        React.createElement(ComposerTools, {
          sessionId: 'session-1', session: { ...blankSession, blank: false },
          input: attachmentInput,
          inputActions: attachmentActions,
          useSessions: (selector: (state: typeof sessions) => unknown) => selector(sessions),
        }),
      ))
      await new Promise((resolveTick) => setTimeout(resolveTick, 0))
    })
    assert.equal(mount.querySelector('.ap-composer-tools input[type="file"]'), null, 'main chat file selection belongs to the native DSH attachment control')
    assert.equal(mount.querySelector('.ap-composer-tools button[title*="上传文件到对话"]'), null, 'the native attachment button must not have a duplicate custom uploader')
    assert.ok(mount.querySelector('.ap-composer-tools button[title="加入文件夹地址（不上传文件）"]'), 'folder references must remain available in the composer')
    await act(async () => {
      dom.window.dispatchEvent(new dom.window.CustomEvent('agent-pi-attach-file', {
        detail: {
          source: 'mention',
          items: [{
            id: 'expense-pdf', name: 'expense.pdf', kind: 'pdf', loaded: true,
            path: 'C:\\workspace\\expense.pdf', relativePath: 'expense.pdf', cwd: 'C:\\workspace',
          }],
        },
      }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 0))
    })
    const composerInput = mount.querySelector('[data-composer-input]')!
    await act(async () => {
      composerInput.dispatchEvent(new dom.window.KeyboardEvent('keydown', {
        key: 'Enter', bubbles: true, cancelable: true,
      }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 30))
    })
    assert.equal(attachmentSubmitCalls, 1, 'Lexical Enter must submit through the Agent Pi attachment transaction')
    const visionCalls = fetchCalls.filter((call) => call.url.includes('/api/agent-pi/llm/vision/read'))
    const prepareCall = visionCalls.find((call) => Array.isArray(call.files))
    const commitCall = visionCalls.find((call) => call.action === 'commit')
    assert.equal(visionCalls.length, 2)
    assert.ok(prepareCall?.transactionId)
    assert.equal(commitCall?.transactionId, prepareCall.transactionId)
    assert.match(attachmentInput.draft, /@expense\.pdf/)
    const attachmentFramedDraft = attachmentInput.draft
    await act(async () => {
      attachmentInputStore.set({ ...attachmentInput, phase: 'plain', draft: '', draftRev: attachmentInput.draftRev + 1 })
      sessionSnapshot.nodes.push({ kind: 'user', seq: 1, content: [{ type: 'text', text: attachmentFramedDraft }] })
      sessionListeners.forEach((listener) => listener())
      await new Promise((resolveTick) => setTimeout(resolveTick, 20))
    })

    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    const Workbench = registered.get('workbench')
    assert.equal(typeof Workbench, 'function')
    workflow.stages.push({id:'tender-document-analysis',labelZh:'招标文件解析',hintZh:'解析条款和工程量清单',prompt:'',skillSlugs:[]})
    workflow.stages.push({id:'bid-decision',labelZh:'投标决策与重大风险',hintZh:'审查实际成果',prompt:'',skillSlugs:[],approvalGate:{approveLabelZh:'批准本阶段',promptZh:'核对阶段成果'}} as never)
    Object.assign(workbenchSnapshot.projects[0].stages,{'tender-document-analysis':{id:'tender-document-analysis',status:'idle',tasks:[]},'bid-decision':{id:'bid-decision',status:'idle',tasks:[]}})
    Object.assign(workbenchSnapshot.projects[0],{stageAvailability:{'project-setup':{canReviewGaps:true},'bid-decision':{canPrepare:false,canApprove:false,waitingHuman:false,reason:'请先完成前序阶段「招标文件解析」。'}}})
    await act(async () => {
      rootView!.render(React.createElement(Workbench, {
        sessionId: 'session-1',
        useSessions: (selector: (state: typeof sessions) => unknown) => selector(sessions),
        openView: (view: string, focus: string) => fetchCalls.push({ url: 'open-view:' + view + ':' + focus }),
      }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 30))
    })
    const rendered = mount.textContent || ''
    assert.match(rendered, /通用投标/)
    assert.match(rendered, /知识面导航与证据/)
    assert.match(rendered, /影子树 1 份/)
    assert.ok(rendered.includes('五域覆盖：有未读节点/证据/结论缺口'))
    assert.match(rendered, /结构化证据 2 条/)
    assert.match(rendered, /默认切换仍受真实项目 80–120 项评测/)
    assert.ok(rendered.includes('[kb:…]/[src:…]/[ev:…]'))
    assert.match(rendered, /执行态（主智能体回写）/)
    assert.match(rendered, /事实态（系统核验）/)
    assert.match(rendered, /登记并核验投标资料/)
    assert.match(rendered, /资料齐套检查/)
    assert.match(rendered, /用户要求（最高优先级）/)
    assert.match(rendered, /只修改重大风险结论，不要重做已完成的招标文件解析/)
    const decisionRow=Array.from(mount.querySelectorAll('.ap-stage-row')).find(row=>row.textContent?.includes('投标决策'))!
    const decisionButtons=Array.from(decisionRow.querySelectorAll('button'))
    assert.equal(decisionButtons.find(row=>row.textContent==='进入此阶段')?.disabled,true,'later stages cannot prepare while their authoritative predecessor is unfinished')
    assert.equal(decisionButtons.find(row=>row.textContent==='批准本阶段')?.disabled,true,'approval follows the same authoritative readiness shown in the task summary')
    assert.match(decisionRow.textContent || '',/请先完成前序阶段「招标文件解析」/)
    const readsBefore=fetchCalls.filter(call=>call.url.includes('/api/agent-pi/workbench')).length
    await act(async()=>{
      dom.window.dispatchEvent(new dom.window.CustomEvent('agent-pi-task-snapshot',{detail:{sessionId:'session-1',binding:{cwd:'C:/workspace'}}}))
      await new Promise(resolveTick=>setTimeout(resolveTick,20))
    })
    assert.ok(fetchCalls.filter(call=>call.url.includes('/api/agent-pi/workbench')).length>readsBefore,'the mounted workbench immediately rereads a changed shared task')
    const satisfyRequirement = Array.from(mount.querySelectorAll('button')).find((button) => button.textContent === '标记已落实')
    assert.ok(satisfyRequirement)
    await act(async () => {
      satisfyRequirement.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 40))
    })
    const acceptRequirement = Array.from(mount.querySelectorAll('button')).find((button) => button.textContent === '采用为验收口径')
    assert.ok(acceptRequirement)
    await act(async () => {
      acceptRequirement.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 40))
    })
    assert.equal(fetchCalls.filter((call) => call.action === 'satisfy_requirement').length, 1)
    assert.equal(fetchCalls.filter((call) => call.action === 'accept_requirement').length, 1)
    assert.match(mount.textContent || '', /已采用为验收口径/)
    const reviewButton = Array.from(mount.querySelectorAll('button')).find(button => button.textContent === '核对缺口并继续')
    assert.ok(reviewButton)
    let confirmation = ''
    dom.window.confirm = text => { confirmation = String(text); return false }
    await act(async () => { reviewButton.click(); await new Promise(tick => setTimeout(tick, 30)) })
    assert.match(confirmation, /报价表尚未解析/)
    assert.match(confirmation, /不授权联网、外发、签章或递交/)
    assert.equal(fetchCalls.some(call => call.action === 'accept_stage_gaps'), false)
    dom.window.confirm = () => true
    await act(async () => { reviewButton.click(); await new Promise(tick => setTimeout(tick, 30)) })
    const accepted = fetchCalls.filter(call => call.action === 'accept_stage_gaps')
    assert.equal(accepted.length, 1)
    assert.equal((accepted[0] as any).approvalFingerprint, 'snapshot-1')
    assert.equal(accepted[0].stageId, 'project-setup')
    assert.equal(fetchCalls.filter(call => call.action === 'resume').length, 1)
    const runtimeBudget=Array.from(mount.querySelectorAll('details')).find(row=>row.querySelector('summary')?.textContent==='DSH 自动阶段执行预算')
    assert.ok(runtimeBudget,'the workbench retains its execution limits')
    assert.equal(runtimeBudget.querySelectorAll('input[type=number]').length,4,'only rounds, tokens, elapsed time and no-progress limits remain')
    assert.doesNotMatch(runtimeBudget.textContent || '',/金额上限 USD/)
    const roundsInput = runtimeBudget.querySelector<HTMLInputElement>('input[type=number]')!
    assert.equal(roundsInput.disabled, false)
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(roundsInput, '128')
      roundsInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    })
    const continueProject = Array.from(mount.querySelectorAll('button')).find((button) => button.textContent?.includes('继续推进'))
    assert.ok(continueProject, 'workbench continue action did not render')
    await act(async () => {
      continueProject.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 40))
    })
    assert.deepEqual(promptTexts, [], 'the renderer never submits the host-owned task prompt')
    const hostDispatches = fetchCalls.filter((call) => call.action === 'runtime_dispatch')
    assert.equal(hostDispatches.length, 1)
    assert.deepEqual({ sessionId: hostDispatches[0].sessionId, module: hostDispatches[0].module, projectId: hostDispatches[0].projectId, stageId: hostDispatches[0].stageId, key: hostDispatches[0].key }, { sessionId: 'session-1', module: 'tender', projectId: 'p1', stageId: 'project-setup', key: 'project-setup|running|||' })
    assert.deepEqual(hostDispatches[0].limits, { maxRounds: 128 }, 'DSH continuation submits only the explicitly edited ceiling without any retired executor branch or monetary cap')
    assert.match(hostDispatches[0].url, /\/api\/agent-pi\/stage\?cwd=C%3A%5Cworkspace/)
    assert.equal(fetchCalls.filter((call) => call.action === 'mark_dispatched').length, 0, 'dispatch receipts are recorded by the host')
    assert.equal(fetchCalls.filter((call) => call.url.startsWith('open-view:chat:')).length, 1)

    const legacy = structuredClone(workbenchSnapshot.projects[0])
    workbenchSnapshot.modules.push({ id: 'engineering', labelZh: '工程图纸与算量', builtin: true, disabled: false })
    Object.assign(legacy.project, { module: 'china-tender', name: '历史投标项目' })
    workbenchSnapshot.projects.push(legacy)
    await act(async () => {
      dom.window.dispatchEvent(new dom.window.CustomEvent('agent-pi-project-state-changed'))
      await new Promise(tick => setTimeout(tick, 30))
    })
    const legacyButton = Array.from(mount.querySelectorAll('.ap-proj')).find(button => button.textContent?.includes('历史投标项目'))
    assert.ok(legacyButton)
    await act(async () => { legacyButton.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) })
    assert.equal(mount.querySelector('.ap-ov-hd h1')?.textContent, '历史投标项目')
    assert.equal(mount.querySelectorAll('.ap-proj.on').length, 1)
    workbenchSnapshot.projects.pop()

    assert.equal(mount.querySelector('.ap-dm'), null)
    const engineering = Array.from(mount.querySelectorAll('.ap-mod')).find(button => button.textContent?.includes('工程图纸'))
    assert.ok(engineering)
    await act(async () => { engineering.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) })
    assert.equal(mount.querySelector('.ap-dm h2')?.textContent, '图纸建模与核量')
    assert.equal(mount.querySelector('.ap-dm select')?.getAttribute('title'), '工程图.dxf')
    assert.ok(fetchCalls.some(call => call.url.includes('/engineering/drawing-model?sessionId=session-1&cwd=')))
    const withDrawing = structuredClone(workbenchSnapshot.projects[0])
    Object.assign(withDrawing.project, { module: 'engineering', projectId: 'eng1', name: '工程项目' })
    workbenchSnapshot.projects.push(withDrawing)
    await act(async () => {
      dom.window.dispatchEvent(new dom.window.CustomEvent('agent-pi-project-state-changed'))
      await new Promise(tick => setTimeout(tick, 30))
    })
    assert.equal(mount.querySelectorAll('.ap-ov-main .ap-dm').length, 1)
    assert.ok(fetchCalls.some(call => call.url.includes('/engineering/drawing-model?projectId=eng1&cwd=')))
    workbenchSnapshot.projects.pop()
    workbenchSnapshot.modules.pop()

    await act(async()=>rootView!.unmount())
    rootView=createRoot(mount)
    const TaskGuide=registered.get('agent-pi-task-guide')
    assert.equal(typeof TaskGuide,'function')
    const navigation: string[]=[]
    taskGuideEnabled=true
    const SummaryDock=registered.get('agent-pi-professional-summary')
    assert.equal(typeof SummaryDock,'function')
    const guideOpenView=(view:string)=>navigation.push('guide:'+view)
    const dockOpenView=(view:string)=>navigation.push('dock:'+view)
    const dockProps={key:'dock',sessionId:'review-session',openView:dockOpenView,useStore:()=> 'agent-pi-task-guide'}
    await act(async()=>{
      dom.window.dispatchEvent(new dom.window.Event('focus'))
      await new Promise(resolveTick=>setTimeout(resolveTick,20))
      rootView!.render(React.createElement(React.Fragment,null,React.createElement(SummaryDock,dockProps),React.createElement(TaskGuide,{key:'guide',sessionId:'review-session',openView:guideOpenView})))
      await new Promise(resolveTick=>setTimeout(resolveTick,30))
    })
    assert.match(mount.textContent || '',/按实际资料核验当前阶段/)
    const executionPanel=mount.querySelector('[data-task-execution="needs_review"]')
    assert.ok(executionPanel,'generated Current task displays the actual host execution projection')
    assert.match(executionPanel.textContent || '',/原主会话：review-session|当前尝试：actual-host-attempt/)
    assert.match(executionPanel.textContent || '',/本轮依据：知识库 1 · 主范本 1 · 技能 2/)
    assert.match(executionPanel.textContent || '',/父子模型轮次：4 \/ 64，剩余 60/)
    assert.match(executionPanel.textContent || '',/范本版本待核对，保留原主会话。/)
    for(const label of ['执行计划','项目依据','交付检查','任务概览']){
      const tab=Array.from(mount.querySelectorAll('button')).find(row=>row.textContent===label)!
      await act(async()=>tab.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})))
      assert.ok(mount.querySelector('.ap-task-guide'),'generated native task view stays mounted for '+label)
    }
    const openBoundProject=Array.from(mount.querySelectorAll('button')).find(row=>row.textContent==='查看工作台阶段')!
    await act(async()=>openBoundProject.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})))
    assert.deepEqual(navigation,['guide:workbench'],'navigation uses the task view owner session, even when the global composer points elsewhere')
    assert.equal(dom.window.sessionStorage.getItem('ap-wb-module'),'report')
    assert.equal(dom.window.sessionStorage.getItem('ap-wb-project'),'bound-project')
    await act(async()=>{
      rootView!.render(React.createElement(React.Fragment,null,React.createElement(SummaryDock,{...dockProps,useStore:()=> 'chat'})))
      await new Promise(resolveTick=>setTimeout(resolveTick,20))
    })
    const openAfterReturn=Array.from(mount.querySelectorAll('button')).find(row=>row.textContent==='查看工作台阶段')!
    assert.ok(openAfterReturn,'the shared summary returns with the original dock owner')
    await act(async()=>openAfterReturn.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})))
    assert.deepEqual(navigation,['guide:workbench','dock:workbench'],'unmounting Current task does not remove the still-mounted dock navigation owner')
    taskGuideEnabled=false
    await act(async()=>{
      dom.window.dispatchEvent(new dom.window.Event('focus'))
      await new Promise(resolveTick=>setTimeout(resolveTick,20))
    })

    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    dom.window.sessionStorage.setItem('ap-wb-module', 'modules')
    sessionSnapshot.blank = true
    await act(async () => {
      rootView!.render(React.createElement(Workbench, {
        sessionId: 'session-1',
        session: { ...blankSession, blank: true },
        useSessions: (selector: (state: typeof blankSessions) => unknown) => selector(blankSessions),
      }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 40))
    })
    assert.ok(mount.querySelector('.ap-skill-lifecycle'), 'module management includes the skill lifecycle entry')
    assert.match(mount.textContent || '', /候选，尚未加载/)
    assert.match(mount.textContent || '', /旧手工版本，未验证/)
    assert.ok(fetchCalls.some(call => call.url.includes('/api/agent-pi/skills?sessionId=session-1')), 'skill management reads the actual selected parent session')
    const distill = Array.from(mount.querySelectorAll('button')).find((button) => button.textContent?.includes('做过一单'))
    assert.ok(distill, 'native module-create entry did not render')
    await act(async () => {
      distill.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 40))
    })
    assert.deepEqual(presetSelectCalls, [{ sessionId: 'session-1', preset: 'cordis' }])
    assert.match(promptTexts.at(-1) || '', /DSH 原生「创造模式」/)
    assert.match(promptTexts.at(-1) || '', /不能把“文件存在”当成“用户认可”/)
    assert.match(promptTexts.at(-1) || '', /来源会话：session-1/)

    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    dom.window.sessionStorage.setItem('ap-wb-module', 'modules')
    sessionSnapshot.blank = false
    const nonblankSessions = { byId: { 'session-1': { id: 'session-1', retainedBy: { mainView: 1 }, cwd: 'C:/workspace', blank: false } } }
    await act(async () => {
      rootView!.render(React.createElement(Workbench, {
        sessionId: 'session-1',
        session: { ...blankSession, blank: false },
        useSessions: (selector: (state: typeof nonblankSessions) => unknown) => selector(nonblankSessions),
      }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 40))
    })
    const custom = Array.from(mount.querySelectorAll('button')).find((button) => button.textContent?.includes('步骤就不一样'))
    assert.ok(custom, 'custom module-create entry did not render')
    await act(async () => {
      custom.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }))
      await new Promise((resolveTick) => setTimeout(resolveTick, 40))
    })
    assert.deepEqual(sessionCreateCalls, [{ cwd: 'C:/workspace', agentPreset: 'cordis' }])
    assert.equal(openedSessionIds.at(-1), 'session-create-mode')
    assert.match(promptTexts.at(-1) || '', /项目根目录：C:[\\/]workspace/)

    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    dom.window.sessionStorage.setItem('ap-wb-module', 'kb')
    await act(async () => {
      rootView!.render(React.createElement(Workbench, { sessionId: 'session-1', useSessions: (selector: (state: typeof nonblankSessions) => unknown) => selector(nonblankSessions) }))
      await new Promise(resolveTick => setTimeout(resolveTick, 40))
    })
    const versionDetails = Array.from(mount.querySelectorAll('details')).find(row => row.querySelector('summary')?.textContent === '来源与不可变版本')
    assert.ok(versionDetails, 'knowledge management exposes source applicability and immutable versions')
    await act(async () => { versionDetails.open = true; versionDetails.dispatchEvent(new dom.window.Event('toggle')); await new Promise(resolveTick => setTimeout(resolveTick, 20)) })
    assert.match(versionDetails.textContent || '', /生成内容不能作为自身的独立依据/)
    assert.match(versionDetails.textContent || '', new RegExp('v' + 'b'.repeat(64)))
    assert.equal(versionDetails.querySelector<HTMLInputElement>('input[type=date]')?.value, '2026-02-06')

    // A mounted workbench retains its owner while another native composer updates
    // the module-level active session between render and a human action.
    await act(async () => rootView!.unmount())
    rootView = createRoot(mount)
    Object.assign(alternateSessions, {
      'owner-session': { id: 'owner-session', retainedBy: { mainView: 1 }, cwd: 'C:/workspace', blank: false },
      'elsewhere-session': { id: 'elsewhere-session', retainedBy: { mainView: 1 }, cwd: 'C:/workspace', blank: false },
    })
    const ownerCallsStart = fetchCalls.length
    dom.window.sessionStorage.setItem('ap-wb-module', 'modules')
    await act(async () => {
      rootView!.render(React.createElement(Workbench, { sessionId: 'owner-session', useSessions: selector => selector({ byId: alternateSessions }) }))
      await new Promise(resolveTick => setTimeout(resolveTick, 30))
    })
    const elsewhereMount = dom.window.document.createElement('div')
    dom.window.document.body.appendChild(elsewhereMount)
    const elsewhereRoot = createRoot(elsewhereMount)
    let elsewhereRender = 0
    const activateElsewhere = async () => {
      await act(async () => elsewhereRoot.render(React.createElement(ComposerTools, {
        sessionId: 'elsewhere-session', session: { ...blankSession, sessionId: 'elsewhere-session', blank: false },
        input: { draft: '另一个对话的输入 ' + ++elsewhereRender }, inputActions: { setDraft() {} }, useSessions: selector => selector({ byId: alternateSessions }),
      })))
    }
    try {
      await activateElsewhere()
      const refreshModules = Array.from(mount.querySelectorAll('button')).find(row => row.textContent === '刷新')!
      assert.ok(refreshModules)
      await act(async () => { refreshModules.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise(resolveTick => setTimeout(resolveTick, 20)) })
      const skillLists = fetchCalls.slice(ownerCallsStart).filter(row => row.url.includes('/api/agent-pi/skills') && !row.action)
      assert.ok(skillLists.length)
      assert.ok(skillLists.every(row => row.url.includes('sessionId=owner-session')), 'module-only rerenders must not adopt the unrelated global composer')
      const candidate = Array.from(mount.querySelectorAll('button')).find(row => row.textContent?.includes('候选，尚未加载'))!
      await act(async () => { candidate.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise(resolveTick => setTimeout(resolveTick, 20)) })
      const inputSetter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!
      const caseInputs = Array.from(mount.querySelectorAll<HTMLInputElement>('.ap-skill-detail form input:not([type=checkbox])'))
      for (const [index, value] of ['owner-case', 'input.txt', 'gold.txt', 'actual.txt'].entries()) await act(async () => { inputSetter.call(caseInputs[index], value); caseInputs[index].dispatchEvent(new dom.window.Event('input', { bubbles: true })) })
      await act(async () => mount.querySelector<HTMLInputElement>('.ap-skill-detail form input[type=checkbox]')!.click())
      await act(async () => { mount.querySelector('.ap-skill-detail form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })); await new Promise(resolveTick => setTimeout(resolveTick, 20)) })
      assert.equal(fetchCalls.slice(ownerCallsStart).find(row => row.action === 'validate')?.sessionId, 'owner-session', 'explicit skill validation belongs to the mounted workbench task')
      const tenderTab = Array.from(mount.querySelectorAll('button')).find(row => row.classList.contains('ap-mod') && row.textContent?.includes('投标'))!
      assert.ok(tenderTab)
      await act(async () => { tenderTab.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise(resolveTick => setTimeout(resolveTick, 30)) })
      await activateElsewhere()
      const check = Array.from(mount.querySelectorAll('button')).find(row => row.textContent === '检查')!
      await act(async () => { check.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise(resolveTick => setTimeout(resolveTick, 20)) })
      assert.equal(fetchCalls.slice(ownerCallsStart).find(row => row.action === 'check')?.sessionId, 'owner-session', 'stage checks cannot switch to the unrelated composer session')
      await activateElsewhere()
      const continueOwner = Array.from(mount.querySelectorAll('button')).find(row => row.textContent?.includes('继续推进'))!
      await act(async () => { continueOwner.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise(resolveTick => setTimeout(resolveTick, 30)) })
      const ownerDispatch = fetchCalls.slice(ownerCallsStart).find(row => row.action === 'runtime_dispatch')
      assert.equal(ownerDispatch?.sessionId, 'owner-session')
      assert.equal(ownerDispatch?.projectId, 'p1'); assert.equal(ownerDispatch?.module, 'tender')
      assert.ok(fetchCalls.slice(ownerCallsStart).filter(row => row.action === 'runtime_status').every(row => row.sessionId === 'owner-session'), 'read-only host monitor follows the same workbench owner')
      const knowledgeTab = Array.from(mount.querySelectorAll('button')).find(row => row.classList.contains('ap-mod') && row.textContent?.includes('知识库'))!
      await activateElsewhere()
      await act(async () => { knowledgeTab.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise(resolveTick => setTimeout(resolveTick, 20)) })
      assert.ok(fetchCalls.slice(ownerCallsStart).filter(row => row.url.includes('/api/agent-pi/kb?sessionId=')).every(row => row.url.includes('sessionId=owner-session')), 'selected knowledge remains scoped to the workbench owner')
    } finally {
      await act(async () => elsewhereRoot.unmount()); elsewhereMount.remove()
    }
  } finally {
    for (const dispose of disposers.reverse()) dispose?.()
    if (rootView) await act(async () => rootView!.unmount())
    dom.window.close()
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete (globalThis as Record<string, unknown>)[key]
    }
  }
})
