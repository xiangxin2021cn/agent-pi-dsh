import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = await readFile(new URL('../assets/js/download-count.js', import.meta.url), 'utf8')

function start() {
  const listeners = new Map()
  const label = { hidden: true }
  const ui = {
    '#release-panel': { addEventListener: (name, listener) => listeners.set(name, listener) },
    '[data-download-stats]': { hidden: true },
    '[data-download-count]': {},
    '[data-download-upgrade]': { checked: false, closest: () => label },
  }
  const calls = []
  const fetch = async (url, options) => {
    assert.equal(url, '/api/downloads')
    calls.push(options)
    return { ok: true, json: async () => ({ total: options.method === 'POST' ? 8 : 7 }) }
  }
  const document = {
    querySelector: selector => ui[selector],
    documentElement: { lang: 'en' },
    addEventListener: (type, listener) => listeners.set(type, listener),
  }
  runInNewContext(source, { document, fetch })
  return {
    label, ui, calls, document,
    click(asset, options = {}) {
      const type = options.type || 'click'
      return listeners.get(type)({
        isTrusted: true, type, button: 0,
        target: { closest: () => ({ dataset: { releaseAsset: asset } }) },
        preventDefault: () => assert.fail('Counting must leave the installer link intact'),
        ...options,
      })
    },
  }
}

test('website counts installer clicks without touching the download link', async () => {
  const site = start()
  assert.equal(site.label.hidden, false)
  await site.click('windows-exe')
  assert.equal(site.ui['[data-download-count]'].textContent, '8')
  assert.equal(site.ui['[data-download-stats]'].hidden, false)
  assert.equal(site.calls.length, 2)
  assert.equal(site.calls[1].keepalive, true)
  assert.deepEqual(JSON.parse(site.calls[1].body), { asset: 'windows-exe' })
  await site.click('mac-dmg')
  assert.equal(site.calls.length, 2)
})

test('manual upgrades, checksums, untrusted clicks and the context menu stay out of the counter', async () => {
  const site = start()
  site.ui['[data-download-upgrade]'].checked = true
  await site.click('windows-exe')
  site.ui['[data-download-upgrade]'].checked = false
  await site.click('mac-sha')
  await site.click('linux-deb', { isTrusted: false })
  await site.click('linux-appimage', { type: 'auxclick', button: 2 })
  assert.equal(site.calls.length, 1)
  await site.click('mac-intel-zip', { type: 'auxclick', button: 1 })
  assert.equal(site.calls.length, 2)
  assert.deepEqual(JSON.parse(site.calls[1].body), { asset: 'mac-intel-zip' })
})
