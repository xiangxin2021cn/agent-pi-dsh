import { viewerProxyFixture } from './fixtures/univer-viewer-proxy.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { patchUniver020PeerRanges, patchUniverForDshAlpha1, patchUniverViewerProxy, patchUniverTurnTail } from './patch-univer-alpha1.mjs'

test('Office peer adapter accepts only the reviewed DSH and vendor alpha versions', () => {
  const old = '^0.1.5-rc.3 || ^0.1.7-alpha.2 || ^0.1.7-rc.1'
  const peers = Object.fromEntries([
    'attachment', 'host-webserver', 'llm', 'session', 'settings', 'skill', 'tools',
  ].map(name => [`@deepseek-ai/dsh-${name}`, old]))
  peers['@deepseek-ai/cordis'] = '^4.0.2'
  peers['@deepseek-ai/schemastery'] = '^3.18.1'
  const source = JSON.stringify({ name: 'dsh-univer-office', version: '0.3.5', peerDependencies: peers })
  const patched = patchUniver020PeerRanges(source)
  for (const [name, value] of Object.entries(JSON.parse(patched).peerDependencies)) {
    if (name === '@deepseek-ai/cordis') assert.equal(value, '^4.0.2 || 4.0.5-alpha.1')
    else if (name === '@deepseek-ai/schemastery') assert.equal(value, '^3.18.1 || 3.18.5-alpha.1')
    else assert.equal(value, old + ' || 0.2.0-rc.1 || 0.2.0-rc.2 || 0.2.1-alpha.1')
  }
  assert.equal(patchUniver020PeerRanges(patched), patched)
  assert.throws(() => patchUniver020PeerRanges(source.replace(old, '^0.9.0')), /unexpected Univer DSH peer range/)
  assert.throws(() => patchUniver020PeerRanges(source.replace('^4.0.2', '^5.0.0')), /unexpected Univer vendor peer range/)
})

for (const version of ['0.3.6', '0.3.7']) test(`Office ${version} retains its official peer ranges and adds only the reviewed kernel versions`, () => {
  const original = '^0.1.5-rc.3 || ^0.1.7-rc.1 || ^0.2.0-rc.1'
  const peers = Object.fromEntries([
    'attachment', 'host-webserver', 'llm', 'session', 'settings', 'skill', 'tools',
  ].map(name => [`@deepseek-ai/dsh-${name}`, original]))
  peers['@deepseek-ai/cordis'] = '^4.0.2'
  peers['@deepseek-ai/schemastery'] = '^3.18.1'
  const source = JSON.stringify({ name: 'dsh-univer-office', version, peerDependencies: peers })
  const patched = patchUniver020PeerRanges(source)
  for (const [name, value] of Object.entries(JSON.parse(patched).peerDependencies)) {
    if (name === '@deepseek-ai/cordis') assert.equal(value, '^4.0.2 || 4.0.5-alpha.1')
    else if (name === '@deepseek-ai/schemastery') assert.equal(value, '^3.18.1 || 3.18.5-alpha.1')
    else assert.equal(value, original + ' || 0.2.1-alpha.1' + (version === '0.3.7' ? ' || 0.2.1-alpha.2 || 0.2.1-alpha.4 || 0.2.1-alpha.5 || 0.2.1-rc.3' : ''))
  }
  assert.equal(patchUniver020PeerRanges(patched), patched)
  assert.throws(() => patchUniver020PeerRanges(source.replace(original, '^0.3.0')), /unexpected Univer DSH peer range/)
  if (version === '0.3.7') {
    const previous = source.replaceAll(original, original + ' || 0.2.1-alpha.1 || 0.2.1-alpha.2 || 0.2.1-alpha.4')
    assert.equal(patchUniver020PeerRanges(previous), patched)
    assert.throws(() => patchUniver020PeerRanges(patched.replaceAll('0.2.1-alpha.5', '0.2.1-alpha.6')), /unexpected Univer DSH peer range/)
    assert.throws(() => patchUniver020PeerRanges(patched.replaceAll('0.2.1-rc.3', '0.2.1-rc.4')), /unexpected Univer DSH peer range/)
  }
})

test('alpha.2 list adapter preserves selected Office card data and skips unrelated turns', () => {
  const source = `
    function PreviewCard(props) {
      const timeline = props.useChat((snapshot) => snapshot.timeline);
      const cwd = props.useSessions((state) => state.byId[props.sessionId]?.cwd);
      return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(PreviewCardContent, { ...props, timeline, cwd });
    }
    const registration = {
      name: "conversation.chat.turnTail",
              priority: -10,
              select: selectUniverTurn,
    };
    return { PreviewCard, registration };
  `
  const adapted = patchUniverTurnTail(source)
  assert.equal(patchUniverTurnTail(adapted), adapted)
  assert.throws(() => patchUniverTurnTail(source.replace('priority: -10', 'priority: -20')), /layout does not match/)
  const { PreviewCard, registration } = new Function('import_jsx_runtime3', 'PreviewCardContent', 'selectUniverTurn', adapted)(
    { jsx: (_type, props) => props }, 'content', owner => owner.turn.files.length ? owner.turn : null,
  )
  assert.equal(registration.id, 'univer-turn-preview')
  assert.equal(registration.order, -10)
  assert.equal(registration.select, undefined)
  const props = { sessionId: 's', turn: { files: ['sheet.univer'], turn: 2 }, useChat: fn => fn({ timeline: 'timeline' }), useSessions: fn => fn({ byId: { s: { cwd: '/work' } } }) }
  assert.equal(PreviewCard(props).matched, props.turn)
  assert.equal(PreviewCard(props).cwd, '/work')
  assert.equal(PreviewCard({ ...props, turn: { files: [] } }), null)
})

const newline = String.fromCharCode(10)
const legacyClient = [
  'var inject = ["slots", "locale", "conversationEvents"];',
  'ctx.conversationEvents.register(univerTurnDefinition);',
  'function turnFilesOfSession(session, cwd) {',
  '      if (session === void 0) return [];',
  '      for (const turn of session.chat.timeline.turns.values()) {',
  'const session = props.useSession((snapshot) => snapshot);',
  'const latestTurns = React4.useMemo(() => latestWorktreeTurns(session), [session]);',
  'function latestWorktreeTurns(session) {',
  '      const latest = /* @__PURE__ */ new Map();',
  '      for (const [turnNumber, turn] of session.chat.timeline.turns) {',
  'const cwd = props.useSessions((state) => state.byId[props.sessionId]?.cwd);',
  '      const turnFiles = React6.useMemo(() => turnFilesOfSession(props.session, cwd), [props.session, cwd]);',
  '',
].join(newline)

const nativeClient = [
  'function CombinedSnapshotPreviewCard(props) {',
  '  const timeline = props.useSession((snapshot) => snapshot.chat.timeline);',
  '}',
  'function SplitSnapshotPreviewCard(props) {',
  '  const timeline = props.useChat((snapshot) => snapshot.timeline);',
  '}',
  'function registerConversationDefinition(ctx, definition) {',
  '  const uiConversation = ctx.get("uiConversation");',
  '  if (uiConversation !== void 0) {',
  '    registerDefinition(uiConversation.events, definition);',
  '    return "split";',
  '  }',
  '  const conversationEvents = ctx.get("conversationEvents");',
  '  if (conversationEvents === void 0) {',
  '    throw new Error("dsh-univer-office: active conversation service exposes no event registry");',
  '  }',
  '  registerDefinition(conversationEvents, definition);',
  '  return "combined";',
  '}',
  'var inject = ["slots", "locale", "conversation"];',
  'const PreviewCard = conversationApi === "split" ? SplitSnapshotPreviewCard : CombinedSnapshotPreviewCard;',
  '',
].join(newline)

function fixture(version = '0.2.9', client = legacyClient) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-pi-univer-alpha1-'))
  mkdirSync(join(dir, 'lib'), { recursive: true })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'dsh-univer-office', version }) + newline)
  writeFileSync(join(dir, 'lib/client.js'), client)
  return dir
}

for (const version of ['0.2.9', '0.2.10']) {
  test(`patches Univer ${version} to the current conversation service and snapshots, and is idempotent`, () => {
    const pluginRoot = fixture(version)

    assert.equal(patchUniverForDshAlpha1({ pluginRoot }), 'applied')
    const patched = readFileSync(join(pluginRoot, 'lib/client.js'), 'utf8')
    assert.ok(patched.includes('var inject = ["slots", "locale", "uiConversation"]'))
    assert.ok(patched.includes('ctx.uiConversation.events.register(univerTurnDefinition)'))
    assert.ok(patched.includes('snapshot.views.get("chat")'))
    assert.ok(patched.includes('turnFilesOfSession(chat, cwd)'))
    assert.ok(patched.includes('latestWorktreeTurns(chat)'))
    assert.ok(patched.includes('chat.timeline.turns'))
    assert.ok(!patched.includes('conversationEvents'))
    assert.ok(!patched.includes('session.chat.timeline'))
    assert.ok(!patched.includes('props.useSession('))
    assert.equal(patchUniverForDshAlpha1({ pluginRoot }), 'already-applied')
    assert.equal(readFileSync(join(pluginRoot, 'lib/client.js'), 'utf8'), patched)
  })
}

test('refuses an unverified Univer version without changing it', () => {
  const pluginRoot = fixture('0.2.15', nativeClient)

  assert.throws(
    () => patchUniverForDshAlpha1({ pluginRoot }),
    /Unsupported dsh-univer-office/,
  )
  assert.equal(readFileSync(join(pluginRoot, 'lib/client.js'), 'utf8'), nativeClient)
})

for (const version of ['0.2.13', '0.2.14']) test(`accepts the verified native ${version} conversation adapter without changing one byte`, () => {
  const pluginRoot = fixture(version, nativeClient)

  assert.equal(patchUniverForDshAlpha1({ pluginRoot }), 'native-compatible')
  assert.equal(readFileSync(join(pluginRoot, 'lib/client.js'), 'utf8'), nativeClient)
})

test('refuses a malformed 0.2.13 native adapter without changing it', () => {
  const source = nativeClient.replace(
    'registerDefinition(uiConversation.events, definition);',
    'registerDefinition(definition);',
  )
  const pluginRoot = fixture('0.2.13', source)

  assert.throws(
    () => patchUniverForDshAlpha1({ pluginRoot }),
    /native client layout does not match/,
  )
  assert.equal(readFileSync(join(pluginRoot, 'lib/client.js'), 'utf8'), source)
})

test('accepts the 0.3.0 native API without rewriting it and rejects obsolete or missing registration', () => {
  const source = [
    'var inject = ["slots", "locale", "conversation"];',
    'const uiConversation = ctx.get("uiConversation");',
    'uiConversation.events.register(univerTurnDefinition);',
    'props.useChat((snapshot) => snapshot.timeline)',
    'throw new Error("dsh-univer-office: active DSH Client exposes no uiConversation service");',
  ].join(newline)
  const pluginRoot = fixture('0.3.0', source)
  writeFileSync(join(pluginRoot, 'lib/index.js'), viewerProxyFixture)
  assert.equal(patchUniverForDshAlpha1({ pluginRoot }), 'native-compatible')
  assert.equal(readFileSync(join(pluginRoot, 'lib/client.js'), 'utf8'), source)
  for (const invalid of [source.replace('uiConversation.events.register(univerTurnDefinition);', ''), source + '\nprops.useSession(() => {})']) {
    writeFileSync(join(pluginRoot, 'lib/client.js'), invalid)
    assert.throws(() => patchUniverForDshAlpha1({ pluginRoot }), /native client/)
    assert.equal(readFileSync(join(pluginRoot, 'lib/client.js'), 'utf8'), invalid)
  }
})

test('refuses a mismatched 0.2.9 client layout without changing it', () => {
  const source = 'export const inject = []' + newline
  const pluginRoot = fixture('0.2.9', source)

  assert.throws(
    () => patchUniverForDshAlpha1({ pluginRoot }),
    /client layout does not match/,
  )
  assert.equal(readFileSync(join(pluginRoot, 'lib/client.js'), 'utf8'), source)
})

test('development and materialization entrypoints enforce Univer alpha.1 compatibility', () => {
  const root = join(import.meta.dirname, '..')
  for (const file of [
    'scripts/init-tender-profile.ps1',
    'scripts/materialize-dsh-univer-office.mjs',
  ]) {
    assert.ok(readFileSync(join(root, file), 'utf8').includes('patch-univer-alpha1'))
  }
})

test('development vendoring and all desktop packages materialize the official compatible Office plugin', () => {
  const root = join(import.meta.dirname, '..')
  const vendorSource = readFileSync(join(root, 'scripts/vendor-dsh-plugins.ps1'), 'utf8')
  const windowsSource = readFileSync(join(root, 'scripts/pack-win.ps1'), 'utf8')
  const portableSource = readFileSync(join(root, 'scripts/pack-runtime-payload.mjs'), 'utf8')

  assert.match(vendorSource, /materialize-dsh-univer-office/)
  assert.doesNotMatch(vendorSource, /Set-Content[^\n]+dsh-univer-office\.pin/)
  assert.match(windowsSource, /IncludeLicensedUniver/)
  assert.match(windowsSource, /materialize-dsh-univer-office/)
  assert.match(windowsSource, /univer-public-release/)
  assert.match(portableSource, /univer-public-release/)
  assert.match(portableSource, /materialize-dsh-univer-office/)
  assert.match(portableSource, /await materializeDshUniverOffice\(/)
  assert.doesNotMatch(portableSource, /removeBundledUniverFromProduct|sanitize/)
})

test('Viewer tunnel preserves the ticket and queued/live text and binary frames', async () => {
  const { EventEmitter } = await import('node:events')
  const patched = patchUniverViewerProxy(viewerProxyFixture)
  assert.equal(patchUniverViewerProxy(patched),patched)
  assert.throws(()=>patchUniverViewerProxy('unknown host layout'),/Viewer proxy layout/)
  const client = new EventEmitter(), upstream = new EventEmitter(), sent = [], received = []
  upstream.readyState = 0
  upstream.send = (data,options)=>sent.push({data:String(data),...options})
  client.send = (data,options)=>received.push({data:String(data),...options})
  const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor
  const run = new AsyncFunction('target','rewriteLoopback','resolveOrigin','req','client','upstream','toBuffer',patched)
  const url = await run('/uf/test/events',x=>x,async()=>'http://127.0.0.1:9999',{url:'/univer-viewer/ws?sessionTicket=fixture%2Bticket'},client,upstream,Buffer.from)
  assert.equal(url.searchParams.get('sessionTicket'),'fixture+ticket')
  client.emit('message',Buffer.from('queued text'),false)
  client.emit('message',Buffer.from('queued bytes'),true)
  upstream.readyState = 1; upstream.emit('open')
  client.emit('message',Buffer.from('live text'),false)
  upstream.emit('message',Buffer.from('reply'),false)
  assert.deepEqual(sent,[{data:'queued text',binary:false},{data:'queued bytes',binary:true},{data:'live text',binary:false}])
  assert.deepEqual(received,[{data:'reply',binary:false}])
})

for (const version of ['0.3.8', '0.3.9', '0.4.0', '0.5.0', '0.5.1']) test(`Office ${version} admits only reviewed DSH peer versions`, () => {
  const original = '^0.1.5-rc.3 || ^0.1.7-rc.1 || ^0.2.0-rc.1 || ^0.2.1-rc.3'
    + (['0.5.0', '0.5.1'].includes(version) ? ' || ^0.2.2-rc.1' : '')
  const peers = Object.fromEntries(['attachment', 'host-webserver', 'llm', 'session', 'settings', 'skill', 'tools'].map(name => ['@deepseek-ai/dsh-' + name, original]))
  peers['@deepseek-ai/cordis'] = '^4.0.2'
  peers['@deepseek-ai/schemastery'] = '^3.18.1'
  const source = JSON.stringify({ name: 'dsh-univer-office', version, peerDependencies: peers }) + '\n'
  const patched = patchUniver020PeerRanges(source)
  if (version === '0.5.1') {
    const actual = JSON.parse(patched).peerDependencies
    for (const [name, range] of Object.entries(peers)) {
      const version = name === '@deepseek-ai/cordis' ? '4.2.0-alpha.1'
        : name === '@deepseek-ai/schemastery' ? '3.20.0-alpha.1' : '0.2.3-alpha.2'
      assert.equal(actual[name], range + ' || ' + version)
    }
    assert.equal(patchUniver020PeerRanges(patched), patched)
  } else {
    assert.equal(patched, source)
  }
  assert.throws(() => patchUniver020PeerRanges(source.replaceAll('^0.2.1-rc.3', '^0.9.0')), /unexpected Univer DSH peer range/)
  assert.throws(() => patchUniver020PeerRanges(source.replace('^4.0.2', '^5.0.0')), /unexpected Univer vendor peer range/)
})

test('Office 0.6.2 checks the sandbox peer and only adds the reviewed alpha.3 host ranges', () => {
  const originalRange = '^0.2.0-rc.1 || ^0.2.1-rc.3 || ^0.2.2-rc.1'
  const peers = Object.fromEntries(['attachment', 'host-webserver', 'llm', 'sandbox', 'session', 'settings', 'skill', 'tools']
    .map(name => ['@deepseek-ai/dsh-' + name, originalRange]))
  peers['@deepseek-ai/cordis'] = '^4.0.2'
  peers['@deepseek-ai/schemastery'] = '^3.18.4'
  const original = JSON.stringify({ name: 'dsh-univer-office', version: '0.6.2', peerDependencies: peers })
  const adapted = patchUniver020PeerRanges(original)
  for (const [name, range] of Object.entries(JSON.parse(adapted).peerDependencies)) {
    const host = name === '@deepseek-ai/cordis' ? '4.2.0-alpha.2' : name === '@deepseek-ai/schemastery' ? '3.20.0-alpha.2' : '0.2.3-alpha.3'
    assert.equal(range, peers[name] + ' || ' + host)
  }
  assert.equal(patchUniver020PeerRanges(adapted), adapted)
  delete peers['@deepseek-ai/dsh-sandbox']
  assert.throws(() => patchUniver020PeerRanges(JSON.stringify({ ...JSON.parse(original), peerDependencies: peers })), /unexpected Univer DSH peer range/)
})
