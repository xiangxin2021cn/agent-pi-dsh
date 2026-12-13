import test from 'node:test'
import assert from 'node:assert/strict'
import { onRequest as feed } from '../functions/api/releases.js'
import { onRequest as download } from '../functions/downloads/[filename].js'
import { release } from '../functions/_windows.js'

const [exe] = release.assets
const origin = 'https://www.agent-pi.app'
const request = (name = exe.name, options = {}) => download({
  request: new Request(origin + '/downloads/' + name, options),
  params: { filename: name },
})

test('mainline Windows update manifest pins the public version, installer and full digest', async () => {
  const response = await feed({ request: new Request(origin + '/api/releases') })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), [release])
  assert.match(release.tag_name, /^v\d+\.\d+\.\d+$/)
  assert.equal(exe.name, 'Agent-Pi-DSH-' + release.tag_name.slice(1) + '-x64.exe')
  assert.equal(exe.browser_download_url, origin + '/downloads/' + exe.name)
  assert.match(exe.digest, /^sha256:[a-f0-9]{64}$/)
  assert.equal((await request('other.exe')).status, 404)
  assert.equal((await request('../' + exe.name)).status, 404)
  assert.equal((await request(exe.name, { method: 'POST' })).status, 405)
})

test('updater receives a same-origin byte stream without cookies or redirects', async t => {
  const calls = []
  const assetHost = 'https://release-assets.githubusercontent.com'
  let target = assetHost
  let total = exe.size
  t.mock.method(globalThis, 'fetch', async (url, { headers, redirect }) => {
    calls.push(String(url))
    assert.equal(redirect, 'manual')
    assert.equal(headers.has('Cookie'), false)
    assert.equal(headers.get('Range'), 'bytes=0-1')
    if (String(url).startsWith('https://github.com/')) {
      return Response.redirect(target + '/asset', 302)
    }
    return new Response('MZ', {
      status: 206, headers: { 'Content-Range': 'bytes 0-1/' + total, 'Content-Length': '2' },
    })
  })
  const read = () => request(exe.name, { headers: { Range: 'bytes=0-1', Cookie: 'private=1' } })
  const result = await read()
  assert.equal(result.status, 206)
  assert.equal(result.headers.get('Location'), null)
  assert.equal(result.headers.get('Content-Range'), 'bytes 0-1/' + total)
  assert.equal(await result.text(), 'MZ')
  assert.deepEqual(calls, [
    'https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/' + release.tag_name + '/' + exe.name,
    assetHost + '/asset',
  ])
  total++
  assert.equal((await read()).status, 503)
  target = 'https://example.com'
  assert.equal((await read()).status, 503)
  assert.equal(calls.length, 5)
})
