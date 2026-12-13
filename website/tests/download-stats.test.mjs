import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import { onRequestGet, onRequestPost } from '../functions/api/downloads.js'

const origin = 'https://www.agent-pi.app'
const endpoint = origin + '/api/downloads'
const schema = readFileSync(new URL('../migrations/0001_download_stats.sql', import.meta.url), 'utf8')

function fixture(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(schema)

  function prepare(sql, bindings = []) {
    return {
      bind: (...values) => prepare(sql, values),
      first: column => db.prepare(sql).get(...bindings)?.[column] ?? null,
      all: () => ({ results: db.prepare(sql).all(...bindings) }),
    }
  }
  const env = {
    DOWNLOAD_STATS: {
      prepare,
      batch(statements) {
        db.exec('BEGIN')
        try {
          const results = statements.map(statement => statement.all())
          db.exec('COMMIT')
          return results
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      },
    },
  }
  return { db, env }
}

function get(env, cookie) {
  const headers = cookie ? { Cookie: cookie } : {}
  return onRequestGet({ request: new Request(endpoint, { headers }), env })
}

function post(env, cookie, asset = 'windows-exe', options = {}) {
  const headers = { Origin: origin, 'Content-Type': 'application/json', ...options.headers }
  if (cookie) headers.Cookie = cookie
  const request = new Request(endpoint, {
    method: 'POST',
    headers,
    body: options.body ?? JSON.stringify({ asset }),
  })
  return onRequestPost({ request, env })
}

async function visitor(env) {
  const response = await get(env)
  return response.headers.get('Set-Cookie').split(';')[0]
}

test('GET shows the current count without adding a visitor', async t => {
  const { db, env } = fixture(t)
  const response = await get(env)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { total: 0 })
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  const setCookie = response.headers.get('Set-Cookie')
  assert.match(setCookie, /^__Host-agent-pi-download-id=[\da-f-]{36}; Path=\/; Max-Age=31536000; Secure; HttpOnly; SameSite=Strict$/)
  assert.equal((await get(env, setCookie.split(';')[0])).headers.get('Set-Cookie'), null)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM website_download_visitors').get().count, 0)
})

test('an anonymous browser adds one download across platforms and repeated clicks', async t => {
  const { db, env } = fixture(t)
  const cookie = await visitor(env)
  const first = await post(env, cookie)
  assert.equal(first.status, 200)
  assert.deepEqual(await first.json(), { total: 1 })
  assert.ok(first.headers.get('Set-Cookie').startsWith(cookie + ';'))
  db.exec(schema)
  const repeated = await Promise.all(
    ['windows-exe', 'mac-dmg', 'mac-zip', 'mac-intel-dmg', 'mac-intel-zip', 'linux-appimage', 'linux-deb']
      .map(asset => post(env, cookie, asset)),
  )
  for (const response of repeated) {
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { total: 1 })
  }
  const id = cookie.split('=')[1]
  assert.equal(db.prepare('SELECT id FROM website_download_visitors').get().id,
    createHash('sha256').update(id).digest('hex'))
  const otherBrowser = await post(env, await visitor(env), 'mac-dmg')
  assert.equal(otherBrowser.status, 200)
  assert.deepEqual(await otherBrowser.json(), { total: 2 })
  assert.deepEqual(await (await get(env)).json(), { total: 2 })
})

test('POST rejects missing cookies, cross-origin writes, and non-installers', async t => {
  const { db, env } = fixture(t)
  const cookie = await visitor(env)
  assert.equal((await post(env)).status, 428)
  assert.equal((await post(env, '__Host-agent-pi-download-id=invalid')).status, 428)
  assert.equal((await post(env, cookie, 'windows-exe', { headers: { Origin: 'https://other.example' } })).status, 403)
  assert.equal((await post(env, cookie, 'windows-exe', { headers: { Origin: 'null' } })).status, 403)
  assert.equal((await post(env, cookie, 'windows-exe', { headers: { 'Content-Type': 'text/plain' } })).status, 415)
  assert.equal((await post(env, cookie, 'windows-exe', { body: '{' })).status, 400)
  assert.equal((await post(env, cookie, 'mac-sha')).status, 400)
  assert.equal((await post(env, cookie, 'https://github.com/elsewhere/installer')).status, 400)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM website_download_visitors').get().count, 0)
  assert.deepEqual(await (await get(env)).json(), { total: 0 })
})

test('missing storage returns an unavailable count', async t => {
  const { env } = fixture(t)
  const response = await get({})
  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), { error: 'unavailable' })
  assert.equal(response.headers.get('Set-Cookie'), null)
  assert.equal((await post({}, await visitor(env))).status, 503)
})
