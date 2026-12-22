import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const univerDshPeers = [
  '@deepseek-ai/dsh-attachment',
  '@deepseek-ai/dsh-host-webserver',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-settings',
  '@deepseek-ai/dsh-skill',
  '@deepseek-ai/dsh-tools',
]
const univerPreviousPeerRange = '^0.1.5-rc.3 || ^0.1.7-alpha.2 || ^0.1.7-rc.1'
const univerRc1PeerRange = univerPreviousPeerRange + ' || 0.2.0-rc.1'
const univerRc2PeerRange = univerRc1PeerRange + ' || 0.2.0-rc.2'
const univer021PeerRange = univerRc2PeerRange + ' || 0.2.1-alpha.1'
const univer036PeerRange = '^0.1.5-rc.3 || ^0.1.7-rc.1 || ^0.2.0-rc.1'
const univer036AdaptedPeerRange = univer036PeerRange + ' || 0.2.1-alpha.1'
const univer037AdaptedPeerRange = univer036AdaptedPeerRange + ' || 0.2.1-alpha.2'
const univer037Alpha4PeerRange = univer037AdaptedPeerRange + ' || 0.2.1-alpha.4'
const univer037Alpha5PeerRange = univer037Alpha4PeerRange + ' || 0.2.1-alpha.5'
const univer037Rc3PeerRange = univer037Alpha5PeerRange + ' || 0.2.1-rc.3'
const univer038PeerRange = univer036PeerRange + ' || ^0.2.1-rc.3'
const univer050PeerRange = univer038PeerRange + ' || ^0.2.2-rc.1'
const univer051Alpha2PeerRange = univer050PeerRange + ' || 0.2.3-alpha.2'
const univer062PeerRange = '^0.2.0-rc.1 || ^0.2.1-rc.3 || ^0.2.2-rc.1'
const reviewedNativePeers = {
  '0.7.0': univer062PeerRange + ' || 0.3.0-rc.1',
  '0.5.1': univer051Alpha2PeerRange,
  '0.6.2': univer062PeerRange + ' || 0.2.3-alpha.3',
}
const univerNativePeerRanges = new Map([
  ['0.3.8', univer038PeerRange],
  ['0.3.9', univer038PeerRange],
  ['0.4.0', univer038PeerRange],
  ['0.5.0', univer050PeerRange],
  ['0.5.1', univer050PeerRange],
  ['0.6.2', univer062PeerRange],
  ['0.7.0', univer062PeerRange],
  ['0.8.2', '^0.3.0-rc.1'],
])
const univer038VendorPeers = {
  '@deepseek-ai/cordis': ['^4.0.2'],
  '@deepseek-ai/schemastery': ['^3.18.1'],
}
const univerVendorPeers = {
  '@deepseek-ai/cordis': ['^4.0.2', '^4.0.2 || 4.0.5-alpha.1'],
  '@deepseek-ai/schemastery': ['^3.18.1', '^3.18.1 || 3.18.5-alpha.1'],
}

function vendorPeerRanges(version) {
  if (version === '0.8.2') return {
    '@deepseek-ai/cordis': ['^4.2.0'],
    '@deepseek-ai/schemastery': ['^3.20.0'],
  }
  if (version === '0.7.0') return {
    '@deepseek-ai/cordis': ['^4.0.2'],
    '@deepseek-ai/schemastery': ['^3.18.4'],
  }
  if (version === '0.6.2') return {
    '@deepseek-ai/cordis': ['^4.0.2', '^4.0.2 || 4.2.0-alpha.2'],
    '@deepseek-ai/schemastery': ['^3.18.4', '^3.18.4 || 3.20.0-alpha.2'],
  }
  if (version === '0.5.1') return {
    '@deepseek-ai/cordis': ['^4.0.2', '^4.0.2 || 4.2.0-alpha.1'],
    '@deepseek-ai/schemastery': ['^3.18.1', '^3.18.1 || 3.20.0-alpha.1'],
  }
  return univerNativePeerRanges.has(version) ? univer038VendorPeers : univerVendorPeers
}

/** Extends only the Office-facing APIs and vendor versions reviewed for this pin. */
export function patchUniver020PeerRanges(source) {
  const manifest = JSON.parse(source)
  const nativeRange = univerNativePeerRanges.get(manifest.version)
  if (manifest.name !== 'dsh-univer-office' || (!nativeRange && !['0.3.5', '0.3.6', '0.3.7'].includes(manifest.version)) || !manifest.peerDependencies) return source
  const ranges = reviewedNativePeers[manifest.version]
    ? [nativeRange, reviewedNativePeers[manifest.version]]
    : nativeRange
    ? [nativeRange]
    : manifest.version === '0.3.7'
    ? [univer036PeerRange, univer036AdaptedPeerRange, univer037AdaptedPeerRange, univer037Alpha4PeerRange, univer037Alpha5PeerRange, univer037Rc3PeerRange]
    : manifest.version === '0.3.6'
    ? [univer036PeerRange, univer036AdaptedPeerRange]
    : [univerPreviousPeerRange, univerRc1PeerRange, univerRc2PeerRange, univer021PeerRange]
  const adaptedRange = ranges.at(-1)
  for (const name of dshPeers(manifest.version)) {
    if (!ranges.includes(manifest.peerDependencies[name])) {
      throw new Error('unexpected Univer DSH peer range: ' + name)
    }
    manifest.peerDependencies[name] = adaptedRange
  }
  for (const [name, ranges] of Object.entries(vendorPeerRanges(manifest.version))) {
    if (!ranges.includes(manifest.peerDependencies[name])) throw new Error('unexpected Univer vendor peer range: ' + name)
    manifest.peerDependencies[name] = ranges.at(-1)
  }
  return nativeRange && !reviewedNativePeers[manifest.version] ? source : JSON.stringify(manifest, null, 2) + '\n'
}

function dshPeers(version) {
  return ['0.6.2', '0.7.0', '0.8.2'].includes(version) ? [...univerDshPeers, '@deepseek-ai/dsh-sandbox'] : univerDshPeers
}

export function assertUniver020PeerRanges(manifest) {
  if (!manifest.peerDependencies) return
  const nativeRange = univerNativePeerRanges.get(manifest.version)
  const adaptedRange = reviewedNativePeers[manifest.version] ?? nativeRange ?? (manifest.version === '0.3.7' ? univer037Rc3PeerRange
    : manifest.version === '0.3.6' ? univer036AdaptedPeerRange : univer021PeerRange)
  for (const name of dshPeers(manifest.version)) {
    if (manifest.peerDependencies[name] !== adaptedRange) throw new Error('Univer DSH peer adaptation missing: ' + name)
  }
  for (const [name, ranges] of Object.entries(vendorPeerRanges(manifest.version))) {
    if (manifest.peerDependencies[name] !== ranges.at(-1)) throw new Error('Univer vendor peer adaptation missing: ' + name)
  }
}
/** Minimal Office 0.3.2 adaptation to DSH 0.1.7's entry-backed settings. */
function replaceOnce(source, before, after) {
  if (source.includes(after)) return source
  if (source.split(before).length !== 2) throw new Error('Univer 0.3.2 settings layout changed; refusing a partial adaptation')
  return source.replace(before, after)
}

export function patchUniver017Host(source) {
  source = replaceOnce(source, '  telemetry: z.boolean().default(true)\n',
    '  autoOpenLivePreview: z.boolean().default(true).volatile(),\n  telemetry: z.boolean().default(true)\n')
  return replaceOnce(source, '  ctx.plugin(plugin_exports2);',
    '  // DSH 0.1.7 projects the root univer Config into settings; no legacy settings.register child.')
}

export function patchUniver017Client(source) {
  source = replaceOnce(source, 'var UNIVER_SETTINGS_NAMESPACE = "univer-office";', 'var UNIVER_SETTINGS_NAMESPACE = "univer";')
  source = replaceOnce(source, 'ctx.inject(["settingsScope"], (settingsCtx) => {', 'ctx.inject(["configForms"], (settingsCtx) => {')
  source = replaceOnce(source,
    'const settings = settingsCtx.settingsScope.bind({\n          namespace: UNIVER_SETTINGS_NAMESPACE\n        });',
    'const settings = settingsCtx.configForms.get(UNIVER_SETTINGS_NAMESPACE);')
  source = replaceOnce(source, 'settingsCtx.slots.inject(\n          "settings.plugin.item",', 'settingsCtx.slots.inject(\n          "settings.section",')
  return replaceOnce(source, 'name: "settings.plugin.item",\n              key: UNIVER_SETTINGS_NAMESPACE,',
    'name: "settings.section",\n              id: "univer-office",\n              order: 35,\n              label: "Univer Office",')
}


const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const legacyPatchVersions = new Set(['0.2.9', '0.2.10'])
const nativeCompatibleVersions = new Set(['0.2.13', '0.2.14', '0.3.0', '0.3.2', '0.3.5', '0.3.6', '0.3.7', ...univerNativePeerRanges.keys()])
const alpha2TurnTailReplacements = [
  ['name: "conversation.chat.turnTail",\n              priority: -10,', 'name: "conversation.chat.turnTail",\n              id: "univer-turn-preview",\n              order: -10,'],
  ['              select: selectUniverTurn,\n', ''],
  ['return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(PreviewCardContent, { ...props, timeline, cwd });', 'const matched = selectUniverTurn(props);\n      if (matched === null) return null;\n      return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(PreviewCardContent, { ...props, matched, timeline, cwd });'],
]

/** alpha.2 changed turnTail from a matching chain to an additive list. */
export function patchUniverTurnTail(source) {
  if (source.includes('id: "univer-turn-preview"')) {
    if (!source.includes('const matched = selectUniverTurn(props);') || source.includes('select: selectUniverTurn,')) {
      throw new Error('dsh-univer-office 0.3.2 partial turn-tail compatibility patch')
    }
    return source
  }
  let result = source
  for (const [before, after] of alpha2TurnTailReplacements) {
    if (result.split(before).length !== 2) throw new Error('dsh-univer-office 0.3.2 native client turn-tail layout does not match')
    result = result.replace(before, after)
  }
  return result
}
const replacements = [
  {
    before: 'var inject = ["slots", "locale", "conversationEvents"];',
    after: 'var inject = ["slots", "locale", "uiConversation"];',
  },
  {
    before: 'ctx.conversationEvents.register(univerTurnDefinition);',
    after: 'ctx.uiConversation.events.register(univerTurnDefinition);',
  },
  {
    before: 'function turnFilesOfSession(session, cwd) {\n      if (session === void 0) return [];',
    after: 'function turnFilesOfSession(chat, cwd) {\n      if (chat === void 0) return [];',
  },
  {
    before: 'for (const turn of session.chat.timeline.turns.values()) {',
    after: 'for (const turn of chat.timeline.turns.values()) {',
  },
  {
    before: 'const session = props.useSession((snapshot) => snapshot);',
    after: 'const chat = props.useConversation((snapshot) => snapshot.views.get("chat"));',
  },
  {
    before: 'const latestTurns = React4.useMemo(() => latestWorktreeTurns(session), [session]);',
    after: 'const latestTurns = React4.useMemo(() => latestWorktreeTurns(chat), [chat]);',
  },
  {
    before: 'function latestWorktreeTurns(session) {\n      const latest = /* @__PURE__ */ new Map();',
    after: 'function latestWorktreeTurns(chat) {\n      const latest = /* @__PURE__ */ new Map();\n      if (chat === void 0) return latest;',
  },
  {
    before: 'for (const [turnNumber, turn] of session.chat.timeline.turns) {',
    after: 'for (const [turnNumber, turn] of chat.timeline.turns) {',
  },
  {
    before: 'const cwd = props.useSessions((state) => state.byId[props.sessionId]?.cwd);\n      const turnFiles = React6.useMemo(() => turnFilesOfSession(props.session, cwd), [props.session, cwd]);',
    after: 'const cwd = props.useSessions((state) => state.byId[props.sessionId]?.cwd);\n      const chat = props.useConversation((snapshot) => snapshot.views.get("chat"));\n      const turnFiles = React6.useMemo(() => turnFilesOfSession(chat, cwd), [chat, cwd]);',
  },
]

const legacyPatchedMarkers = [
  'var inject = ["slots", "locale", "uiConversation"];',
  'ctx.uiConversation.events.register(univerTurnDefinition);',
  'snapshot.views.get("chat")',
]
const legacyObsoleteMarkers = ['conversationEvents', 'session.chat.timeline', 'props.useSession(']
const nativeMarkers = [
  'function registerConversationDefinition(ctx, definition) {',
  'var inject = ["slots", "locale", "conversation"];',
  'props.useChat((snapshot) => snapshot.timeline)',
  'conversationApi === "split" ? SplitSnapshotPreviewCard : CombinedSnapshotPreviewCard',
  'if (uiConversation !== void 0) {',
  'if (conversationEvents === void 0) {',
  'throw new Error("dsh-univer-office: active conversation service exposes no event registry");',
]
const nativeConversationSequence = [
  'const uiConversation = ctx.get("uiConversation");',
  'registerDefinition(uiConversation.events, definition);',
  'return "split";',
  'const conversationEvents = ctx.get("conversationEvents");',
  'registerDefinition(conversationEvents, definition);',
  'return "combined";',
]

export function assertUniverClientCompatibility({ version, source }) {
  if (typeof source !== 'string') {
    throw new Error(`dsh-univer-office ${version || 'unknown'} client layout does not match the compatibility contract`)
  }
  if (legacyPatchVersions.has(version)) {
    for (const marker of legacyPatchedMarkers) {
      if (!source.includes(marker)) {
        throw new Error(`dsh-univer-office ${version} client layout does not match the compatibility patch`)
      }
    }
    for (const marker of legacyObsoleteMarkers) {
      if (source.includes(marker)) {
        throw new Error(`dsh-univer-office ${version} compatibility patch left obsolete marker ${marker}`)
      }
    }
    return 'legacy-patched'
  }
  if (nativeCompatibleVersions.has(version)) {
    if (['0.3.5', '0.3.6', '0.3.7'].includes(version) || univerNativePeerRanges.has(version)) {
      // Upstream now handles the list slot and entry-backed settings itself.
      // Its guarded legacy fallbacks are retained; do not rewrite the bundle.
      for (const marker of [
        'var inject = ["slots", "locale", "conversation", "uiConversation"];',
        'uiConversation.events.register(univerTurnDefinition);',
        'props.useChat((snapshot) => snapshot.timeline)',
        'const matched = selectUniverTurn(props);',
        'id: "univer-turn-preview",',
        ['0.6.2', '0.7.0', '0.8.2'].includes(version) ? 'settingsCtx.configForms.get(UNIVER_CONFIG_ENTRY_ID)' : 'forms.get(UNIVER_CONFIG_ENTRY_ID)',
        'name: "plugins.bundle.config",',
      ]) {
        if (!source.includes(marker)) throw new Error(`dsh-univer-office ${version} native client layout does not match the compatibility contract`)
      }
      return 'native-compatible'
    }
    if (version === '0.3.0' || version === '0.3.2') {
      for (const marker of [
        'var inject = ["slots", "locale", "conversation"];',
        'const uiConversation = ctx.get("uiConversation");',
        'uiConversation.events.register(univerTurnDefinition);',
        'props.useChat((snapshot) => snapshot.timeline)',
        'throw new Error("dsh-univer-office: active DSH Client exposes no uiConversation service");',
      ]) {
        if (!source.includes(marker)) throw new Error(`dsh-univer-office ${version} native client layout does not match the compatibility contract`)
      }
      if (source.includes('conversationEvents') || source.includes('props.useSession(')) {
        throw new Error(`dsh-univer-office ${version} native client contains an obsolete conversation API`)
      }
      if (version === '0.3.2' && (!source.includes('id: "univer-turn-preview"') || !source.includes('const matched = selectUniverTurn(props);') || source.includes('select: selectUniverTurn,'))) {
        throw new Error('dsh-univer-office 0.3.2 native client requires the alpha.2 turn-tail adapter')
      }
      return 'native-compatible'
    }
    for (const marker of nativeMarkers) {
      if (!source.includes(marker)) {
        throw new Error(`dsh-univer-office ${version} native client layout does not match the compatibility contract`)
      }
    }
    let previous = -1
    for (const marker of nativeConversationSequence) {
      const index = source.indexOf(marker, previous + 1)
      if (index === -1) {
        throw new Error(`dsh-univer-office ${version} native client layout does not match the compatibility contract`)
      }
      previous = index
    }
    return 'native-compatible'
  }
  throw new Error(`Unsupported dsh-univer-office for the current DSH conversation API: dsh-univer-office@${version || 'unknown'}`)
}

export function patchUniverViewerProxy(source) {
  // The 0.3.0 SDK appends its collaboration ticket to the tunnel URL. Forward
  // that ticket, and retain WebSocket text/binary framing in both directions.
  const fixes = [
    ['const upstreamUrl = new URL(target, rewriteLoopback(await resolveOrigin()));', 'const upstreamUrl = new URL(target, rewriteLoopback(await resolveOrigin()));\n      const sessionTicket = new URL(req.url, "http://localhost").searchParams.get("sessionTicket");\n      if (sessionTicket !== null) upstreamUrl.searchParams.set("sessionTicket", sessionTicket);'],
    ['client.on("message", (data) => {', 'client.on("message", (data, isBinary) => {'],
    ['upstream.send(data);', 'upstream.send(data, { binary: isBinary });'],
    ['pending.push(toBuffer(data));', 'pending.push({ data: toBuffer(data), isBinary });'],
    ['upstream.send(frame);', 'upstream.send(frame.data, { binary: frame.isBinary });'],
    ['upstream.on("message", (data) => {', 'upstream.on("message", (data, isBinary) => {'],
    ['client.send(data);', 'client.send(data, { binary: isBinary });'],
  ]
  for (const [before, after] of fixes) {
    if (source.includes(after)) continue
    if (source.split(before).length !== 2) throw new Error('dsh-univer-office 0.3.0 Viewer proxy layout does not match the compatibility patch')
    source = source.replace(before, after)
  }
  return source
}

/** rc.3 passes the authenticated Peer to protected HTTP and WebSocket handlers. */
export function patchUniverRc3Host(source) {
  const marker = "function univerPeerRejection(peer) {"
  if (source.includes(marker)) {
    if (source.includes("connection.requestRejection(")) throw new Error("Univer rc.3 authentication adaptation is partial")
    return source
  }
  const replacements = source.includes('function browserRequestRejection(connection, request, peer) {') ? [
    ["function browserRequestRejection(connection, request, peer) {\n  if (peer !== void 0) return peer.signal.aborted ? 401 : void 0;\n  if (typeof connection.requestRejection === \"function\") return connection.requestRejection(request);\n  return 401;\n}",""],
    ["browserRequestRejection(connection, request, peer)","univerPeerRejection(peer)"],
    ["browserRequestRejection(connection, req, peer)","univerPeerRejection(peer)"],
    ["const { gatewayOrigin, sessions, connection } = options;","const { gatewayOrigin, sessions } = options;"],
    ["var inject3 = [\"univer\", \"webServer\", \"sessions\", \"connection\"];","var inject3 = [\"univer\", \"webServer\", \"sessions\"];"],
    ["  const connection = Reflect.get(ctx, \"connection\");\n",""],
    ["handler: createUniverRouter(ctx.univer, ctx.sessions, connection, sandbox)","handler: createUniverRouter(ctx.univer, ctx.sessions, undefined, sandbox)"],
    ["      sessions: ctx.sessions,\n      sandbox,\n      connection\n","      sessions: ctx.sessions,\n      sandbox\n"],
  ] : [
    ["function createUniverRouter(service, sessions, connection) {\n  return async (request, response) => {","function createUniverRouter(service, sessions) {\n  return async (request, response, peer) => {"],
    ["connection.requestRejection(request)","univerPeerRejection(peer)"],
    ["const { gatewayOrigin, sessions, connection } = options;","const { gatewayOrigin, sessions } = options;"],
    ["const httpHandler = async (req, res) => {","const httpHandler = async (req, res, peer) => {"],
    ["const upgradeHandler = (req, socket, head) => {","const upgradeHandler = (req, socket, head, peer) => {"],
    ["connection.requestRejection(req)","univerPeerRejection(peer)"],
    ["var inject3 = [\"univer\", \"webServer\", \"sessions\", \"connection\"];","var inject3 = [\"univer\", \"webServer\", \"sessions\"];"],
    ["  const connection = Reflect.get(ctx, \"connection\");\n",""],
    ["handler: createUniverRouter(ctx.univer, ctx.sessions, connection)","auth: \"required\",\n      handler: createUniverRouter(ctx.univer, ctx.sessions)"],
    ["      sessions: ctx.sessions,\n      connection\n","      sessions: ctx.sessions\n"],
    ["handler: proxy.httpHandler","        auth: \"required\",\n        handler: proxy.httpHandler"],
    ["ctx.webServer.registerUpgrade({ path: \"/univer-viewer/ws\", handler: proxy.upgradeHandler })","ctx.webServer.registerUpgrade({ path: \"/univer-viewer/ws\", auth: \"required\", handler: proxy.upgradeHandler })"],
  ]
  for (const [before, after] of replacements) {
    const count = source.split(before).length - 1
    const expected = before === "browserRequestRejection(connection, req, peer)" || before === "connection.requestRejection(req)" || before === "handler: proxy.httpHandler" ? 2 : 1
    if (count !== expected) throw new Error("Univer rc.3 host layout changed: " + before)
    source = source.replaceAll(before, after)
  }
  return "function univerPeerRejection(peer) {\n  if (peer === undefined || peer.signal.aborted) return 401;\n  return peer.principal.kind === \"owner\" ? undefined : 403;\n}\n" + source
}

// 0.8.2 already supports the rc.4 peer API. Keep the desktop owner-only
// admission rule on all four Office routes without editing the pnpm store.
function prepareOnDemandOffice(pluginRoot, manifest, client) {
  const pin = JSON.parse(readFileSync(new URL('../vendor/office-on-demand.pin.json', import.meta.url), 'utf8'))
  if (pin.name !== manifest.name || pin.version !== manifest.version || !manifest.peerDependencies) {
    throw new Error('Unexpected on-demand Office manifest')
  }
  assertUniver020PeerRanges(manifest)
  const digest = bytes => createHash('sha256').update(bytes).digest('hex')
  const root = realpathSync(pluginRoot)
  const hostPath = join(root, 'lib/index.js')
  const patchPath = join(root, 'cordis.patch.yml')
  for (const path of [hostPath, patchPath, join(root, 'lib/client.js')]) {
    if (!lstatSync(path).isFile() || realpathSync(path) !== path) throw new Error('Unexpected Office file link')
  }
  const original = readFileSync(hostPath, 'utf8')
  if (digest(client) !== pin.clientSha256 || digest(readFileSync(patchPath)) !== pin.patchSha256
      || ![pin.hostSha256, pin.adaptedHostSha256].includes(digest(original))) {
    throw new Error('Unreviewed on-demand Office runtime')
  }
  const adapted = patchUniverRc3Host(original)
  if (digest(adapted) !== pin.adaptedHostSha256) throw new Error('Incomplete on-demand Office admission adapter')
  if (adapted === original) return
  const temporary = join(root, 'lib', '.agent-pi-owner-' + randomUUID() + '.tmp')
  writeFileSync(temporary, adapted, { flag: 'wx', mode: lstatSync(hostPath).mode & 0o777 })
  try {
    renameSync(temporary, hostPath)
  } finally {
    rmSync(temporary, { force: true })
  }
}

export function patchUniverForDshAlpha1({ pluginRoot }) {
  const manifestPath = join(pluginRoot, 'package.json')
  const clientPath = join(pluginRoot, 'lib/client.js')
  if (!existsSync(manifestPath) || !existsSync(clientPath)) {
    throw new Error('dsh-univer-office is incomplete: ' + pluginRoot)
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (manifest.name !== 'dsh-univer-office'
      || (!legacyPatchVersions.has(manifest.version) && !nativeCompatibleVersions.has(manifest.version))) {
    throw new Error(
      'Unsupported dsh-univer-office for the current DSH conversation API: '
      + (manifest.name || 'unknown') + '@' + (manifest.version || 'unknown'),
    )
  }

  let source = readFileSync(clientPath, 'utf8')
  if (nativeCompatibleVersions.has(manifest.version)) {
    if (manifest.version === '0.3.2') {
      const patched = patchUniver017Client(patchUniverTurnTail(source))
      assertUniverClientCompatibility({ version: manifest.version, source: patched })
      const hostPath = join(pluginRoot, 'lib/index.js')
      const originalHost = readFileSync(hostPath, 'utf8')
      const patchedHost = patchUniver017Host(originalHost)
      if (patchedHost !== originalHost) writeFileSync(hostPath, patchedHost, 'utf8')
      if (patched !== source) writeFileSync(clientPath, patched, 'utf8')
      return '017-adapted'
    }
    assertUniverClientCompatibility({ version: manifest.version, source })
    if (manifest.version === '0.8.2') prepareOnDemandOffice(pluginRoot, manifest, source)
    if (['0.4.0', '0.5.0', '0.5.1', '0.6.2', '0.7.0'].includes(manifest.version)) {
      const hostPath = join(pluginRoot, 'lib/index.js')
      const original = readFileSync(hostPath, 'utf8')
      const patched = patchUniverRc3Host(original)
      if (patched !== original) writeFileSync(hostPath, patched, 'utf8')
    }
    if (manifest.version === '0.3.0') {
      const hostPath = join(pluginRoot, 'lib/index.js')
      const original = readFileSync(hostPath, 'utf8')
      const patched = patchUniverViewerProxy(original)
      if (patched !== original) writeFileSync(hostPath, patched, 'utf8')
    }
    return 'native-compatible'
  }
  let changed = false
  for (const { before, after } of replacements) {
    if (source.includes(after)) continue
    if (!source.includes(before)) {
      throw new Error('dsh-univer-office ' + manifest.version + ' client layout does not match the compatibility patch')
    }
    source = source.replace(before, after)
    changed = true
  }
  assertUniverClientCompatibility({ version: manifest.version, source })
  if (changed) writeFileSync(clientPath, source, 'utf8')
  return changed ? 'applied' : 'already-applied'
}

export function main(args = process.argv.slice(2)) {
  const pluginRoot = resolve(args[0] || join(root, 'vendor/dsh-univer-office'))
  const result = patchUniverForDshAlpha1({ pluginRoot })
  process.stdout.write('Univer DSH conversation compatibility: ' + result + String.fromCharCode(10))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
