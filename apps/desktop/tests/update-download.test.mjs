import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { matchingProductRelease } from '../product-identity.mjs'
import { DOWNLOAD_PAGE, RELEASE_FEED, downloadInstaller, officialInstaller, verifyInstaller } from '../update-download.mjs'

const filename = 'Agent-Pi-DSH-3.9.4-x64.exe'
const bytes = Buffer.from('installer fixture')
const digest = createHash('sha256').update(bytes).digest('hex')
const asset = { name: filename, size: bytes.length, browser_download_url: 'https://www.agent-pi.app/downloads/' + filename, digest: 'sha256:' + digest }
const info = officialInstaller(asset, filename)

test('the mainline installer and release page use the official website', () => {
  assert.equal(RELEASE_FEED, 'https://www.agent-pi.app/api/releases')
  assert.equal(DOWNLOAD_PAGE, 'https://www.agent-pi.app/#download')
  assert.equal(info.sha256, digest)
  assert.equal(officialInstaller(null, filename), null)
  assert.throws(() => officialInstaller({ ...asset, browser_download_url: 'https://github.com/' + filename }, filename))
  assert.throws(() => officialInstaller({ ...asset, browser_download_url: asset.browser_download_url + '?next=x' }, filename))
  assert.throws(() => officialInstaller({ ...asset, digest: undefined }, filename))
  assert.throws(() => officialInstaller({ ...asset, size: 0 }, filename))
})

test('background downloads verify content, replace a wrong same-size cache, then reuse valid bytes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-pi-download-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, filename)
  await writeFile(path, Buffer.alloc(asset.size))
  const signal = new AbortController().signal
  let fetched = 0
  const fetcher = async (url, options) => {
    assert.equal(url, asset.browser_download_url)
    assert.equal(options.redirect, 'error')
    assert.equal(options.signal, signal)
    fetched += 1
    return new Response(bytes)
  }
  const progress = []
  const options = { signal, onProgress: n => progress.push(n), fetcher }
  assert.equal(await downloadInstaller(info, dir, options), path)
  assert.equal(await downloadInstaller(info, dir, options), path)
  assert.equal(fetched, 1)
  assert.deepEqual(await readFile(path), bytes)
  assert.deepEqual(await readdir(dir), [filename])
  assert.ok(progress.length > 0)
  await writeFile(path, Buffer.alloc(asset.size))
  assert.equal(await verifyInstaller(path, info), false)
})

test('wrong digests and cancelled transfers never become ready and clear partial files', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-pi-download-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const controller = new AbortController()
  const onProgress = () => {}
  await assert.rejects(downloadInstaller(info, dir, {
    signal: controller.signal, onProgress, fetcher: async () => new Response(Buffer.alloc(asset.size)),
  }), /SHA-256/)
  assert.deepEqual(await readdir(dir), [])

  await assert.rejects(downloadInstaller(info, dir, {
    signal: controller.signal, onProgress,
    fetcher: async () => {
      const response = new Response(new ReadableStream({
        start(stream) { stream.enqueue(bytes.subarray(0, 2)) },
      }))
      setTimeout(() => controller.abort(), 20)
      return response
    },
  }), { name: 'AbortError' })
  assert.deepEqual(await readdir(dir), [])
})

test('Windows startup silently downloads from the first-party feed and stops at ready', async () => {
  const source = await readFile(new URL('../main.mjs', import.meta.url), 'utf8')
  const start = source.indexOf('const UPDATE_REPO')
  const end = source.indexOf('function buildAppMenu', start)
  assert.ok(start >= 0 && end > start)
  let startup
  const updates = []
  const context = {
    DOWNLOAD_PAGE, RELEASE_FEED, officialInstaller, matchingProductRelease, AbortSignal, AbortController, join,
    product: { edition: 'mainline', artifactStem: 'Agent-Pi-DSH', releaseTagPrefix: 'v', userDataName: 'agent-pi-dsh-desktop' },
    process: { platform: 'win32' },
    app: { getVersion: () => '3.9.3', getPath: key => { assert.equal(key, 'temp'); return tmpdir() } },
    mainWindow: { isDestroyed: () => false, webContents: { send: (_channel, data) => updates.push(data.phase) } },
    setTimeout(callback) { startup = callback },
    async fetch(url, options) {
      assert.equal(url, RELEASE_FEED)
      assert.equal(options.redirect, 'error')
      return new Response(JSON.stringify([{ tag_name: 'v3.9.4', assets: [asset] }]))
    },
    async downloadInstaller(details) {
      assert.equal(details.sha256, digest)
      return join(tmpdir(), filename)
    },
    dialog: { showMessageBox() { assert.fail('Startup should not show modal UI') } },
    spawn() { assert.fail('Startup must not run the installer') },
  }
  runInNewContext(source.slice(start, end) + '\nscheduleStartupUpdateCheck(mainWindow)', context)
  await startup()
  assert.deepEqual(updates, ['downloading', 'ready'])
})

test('the indicator sends install only on a real click after download readiness', async () => {
  const source = await readFile(new URL('../preload.cjs', import.meta.url), 'utf8')
  const window = {}
  window.top = window
  const callbacks = {}
  const calls = []
  const nodes = []
  const createElement = () => {
    const element = {
      style: {},
      setAttribute() {},
      append() {},
      attachShadow() { return { append() {} } },
      remove() { this.isConnected = false },
      addEventListener(name, listener) { this[name] = listener },
    }
    nodes.push(element)
    return element
  }
  runInNewContext(source, {
    window,
    location: { protocol: 'http:', hostname: '127.0.0.1' },
    document: {
      readyState: 'complete', documentElement: { lang: 'zh-CN' }, createElement,
      body: { append(element) { element.isConnected = true } },
    },
    require(name) {
      assert.equal(name, 'electron')
      return {
        contextBridge: { exposeInMainWorld() {} },
        ipcRenderer: {
          on(name, callback) { callbacks[name] = callback },
          async invoke(name) { calls.push(name); return null },
        },
      }
    },
  })
  await Promise.resolve()
  const [host, button, center] = nodes
  const render = state => callbacks['update-progress']({}, { background: true, version: '3.9.4', ...state })
  render({ phase: 'downloading', progress: 0.45 })
  assert.equal(center.textContent, '45%')
  assert.equal(host.isConnected, true)
  button.click({ isTrusted: true })
  render({ phase: 'ready', progress: 1 })
  button.click({ isTrusted: false })
  assert.deepEqual(calls, ['update-status'])
  button.click({ isTrusted: true })
  assert.deepEqual(calls, ['update-status', 'update-install-from-indicator'])
  render({ phase: 'error' })
  assert.equal(host.isConnected, false)
})
