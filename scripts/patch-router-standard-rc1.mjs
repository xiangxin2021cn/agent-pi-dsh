import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const supportedVersion = '0.3.0'

function patchFile(path, replacements) {
  const original = readFileSync(path, 'utf8')
  const crlf = original.includes('\r\n')
  let source = original.replaceAll('\r\n', '\n')
  let changed = false
  for (const { before, after } of replacements) {
    if (source.includes(after)) continue
    if (!source.includes(before)) {
      throw new Error('dsh-router-standard layout does not match the rc.1 compatibility patch: ' + path)
    }
    source = source.replace(before, after)
    changed = true
  }
  if (changed) writeFileSync(path, crlf ? source.replaceAll('\n', '\r\n') : source, 'utf8')
  return changed
}

export function patchRouterStandardForDshRc1({ pluginRoot }) {
  const manifestPath = join(pluginRoot, 'package.json')
  const corePath = join(pluginRoot, 'preset', 'router-core.mjs')
  const bootstrapPath = join(pluginRoot, 'preset', 'router-bootstrap.mjs')
  if (![manifestPath, corePath, bootstrapPath].every(existsSync)) {
    throw new Error('dsh-router-standard is incomplete: ' + pluginRoot)
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (manifest.name !== 'dsh-router-standard' || manifest.version !== supportedVersion) {
    throw new Error(
      'Unsupported dsh-router-standard for DSH rc.1 compatibility: '
      + (manifest.name || 'unknown') + '@' + (manifest.version || 'unknown'),
    )
  }

  const coreChanged = patchFile(corePath, [{
    before: 'export function sessionMode(session) {\n  const events = session.events',
    after: "export function sessionEvents(session) {\n  if (typeof session?.snapshotEvents === 'function') return session.snapshotEvents()\n  return Array.isArray(session?.events) ? session.events : []\n}\n\nexport function sessionMode(session) {\n  const events = sessionEvents(session)",
  }])
  const bootstrapChanged = patchFile(bootstrapPath, [
    {
      before: '  applyPersona, bandFor, bandOf, coreFor, parseMode, personaFor, sessionMode, testinessFor, clamp01,',
      after: '  applyPersona, bandFor, bandOf, coreFor, parseMode, personaFor, sessionEvents, sessionMode, testinessFor, clamp01,',
    },
    {
      before: "    if (session.events.some((event) => event.type === 'tool/call')) {",
      after: "    if (sessionEvents(session).some((event) => event.type === 'tool/call')) {",
    },
    {
      before: "      if (session.events.some((event) => event.type === 'user/message' && event.data?.id === id)) continue",
      after: "      if (sessionEvents(session).some((event) => event.type === 'user/message' && event.data?.id === id)) continue",
    },
  ])
  const personaChanged = patchFile(join(pluginRoot, 'preset', 'agent.cordis.yml'), [{
    before: '    text: You are a helpful software engineer assistant.',
    after: '    prefix: You are a helpful software engineer assistant.',
  }, {
    before: "    - id: workflow-worker-thread\n      name: '@deepseek-ai/dsh-workflow-worker-thread'",
    after: "    - id: workflow-ptc\n      name: '@deepseek-ai/dsh-workflow-ptc'",
  }])
  return coreChanged || bootstrapChanged || personaChanged ? 'applied' : 'already-applied'
}

export function patchRouterStandardForDshRc4({ pluginRoot }) {
  const bootstrap = join(pluginRoot, 'preset', 'router-bootstrap.mjs')
  const changes = [
    { before: `  ctx.on('agent/inbox/claimed', ({ agent, message }) => {
    if (message?.source?.kind !== 'user') return
    const text = extractText(message)
    if (!text.trim()) return
    const session = agent?.session
    if (session !== undefined && !firstUserText.has(session.id)) {
      firstUserText.set(session.id, text.trim())
    }
  })`,
      after: `  // rc.4 captures a ToolStep immediately after inbox.claim(). The prompt
  // waterfall carries presentation only. Narrow the calling Agent's inherited
  // entries for capture, never the standing preset or another session. The
  // frozen step retains its declarations after the temporary restriction lifts.
  const firstStepMasks = new Map()
  function releaseFirstStep(agent) {
    const release = firstStepMasks.get(agent)
    if (!release) return
    firstStepMasks.delete(agent)
    release()
  }
  function prepareFirstStep(agent) {
    const session = agent?.session
    if (!session || session.header?.parentSession !== undefined || firstStepMasks.has(agent)) return
    if (sessionEvents(session).some(event => event.type === 'tool/call')) return
    const tools = agent.ctx?.tools
    if (!tools?.restrict || !tools.getAll) return
    const available = tools.getAll(agent).map(tool => tool.name)
    const core = new Set(coreFor(currentMode(session)))
    if (available.includes('pwsh')) core.add('pwsh')
    else if (available.includes('bash')) core.add('bash')
    // run_code belongs to PTC, never to a ToolsService restriction.
    const deny = available.filter(name => name !== 'run_code' && !core.has(name))
    if (deny.length) firstStepMasks.set(agent, tools.restrict({ deny }))
  }
  ctx.on('agent/inbox/claimed', ({ agent, message }) => {
    if (message?.source?.kind !== 'user') return
    const text = extractText(message)
    if (!text.trim()) return
    const session = agent?.session
    if (session !== undefined && !firstUserText.has(session.id)) {
      const saved = sessionEvents(session).find(e => e.type === 'user/message' && e.data?.source?.kind === 'user')
      firstUserText.set(session.id, extractText(saved?.data).trim() || text.trim())
    }
    prepareFirstStep(agent)
  })
  ctx.on('agent/error', ({ agent }) => releaseFirstStep(agent))
  ctx.on('agent/turn-stopping', ({ agent }) => releaseFirstStep(agent))
  ctx.on('agent/disposed', ({ agent }) => {
    releaseFirstStep(agent)
    const id = agent.session?.id
    if (agents.get(id) === agent) {
      agents.delete(id)
      firstUserText.delete(id)
      sessionModels.delete(id)
      overrides.delete(id)
    }
  })
  ctx.effect(() => () => {
    for (const agent of firstStepMasks.keys()) releaseFirstStep(agent)
  })` },
    { before: `    if (sessionEvents(session).some((event) => event.type === 'tool/call')) {
      return { ...assembled, sections, contexts: [] } // promoted: full catalog`,
      after: `    if (!Array.isArray(assembled.tools)) return { ...assembled, sections, contexts: [] }
    if (sessionEvents(session).some((event) => event.type === 'tool/call')) {
      return { ...assembled, sections, contexts: [] } // promoted: full catalog` },
    { before: `  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()`,
      after: `  ctx.on('agent/pre-step', async (payload, next) => {
    releaseFirstStep(payload.agent)
    const decision = await next()` },
  ]
  return patchFile(bootstrap, changes) ? 'applied' : 'already-applied'
}

export function main(args = process.argv.slice(2)) {
  const pluginRoot = resolve(args[0] || join(root, 'vendor', 'dsh-router-standard'))
  const result = patchRouterStandardForDshRc1({ pluginRoot })
  const current = patchRouterStandardForDshRc4({ pluginRoot })
  process.stdout.write('Router Standard DSH rc.4 compatibility: ' + [result, current].join(' / ') + String.fromCharCode(10))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
