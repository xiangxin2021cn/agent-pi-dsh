const allowedAssets = new Set([
  'windows-exe',
  'mac-dmg',
  'mac-zip',
  'mac-intel-dmg',
  'mac-intel-zip',
  'linux-appimage',
  'linux-deb',
])

const cookieName = '__Host-agent-pi-download-id'
const selectTotal = 'SELECT total FROM website_download_total WHERE singleton = 1'

function readVisitorId(request) {
  const prefix = cookieName + '='
  const cookie = request.headers.get('Cookie')?.split(';')
    .map(value => value.trim())
    .find(value => value.startsWith(prefix))
  const id = cookie?.slice(prefix.length)
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ? id : null
}

function json(body, status = 200, visitorId = null) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (visitorId) {
    headers.set('Set-Cookie', cookieName + '=' + visitorId
      + '; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Strict')
  }
  return Response.json(body, { headers, status })
}

export async function onRequestGet({ request, env }) {
  try {
    const total = await env.DOWNLOAD_STATS.prepare(selectTotal).first('total')
    if (!Number.isSafeInteger(total) || total < 0) return json({ error: 'unavailable' }, 503)
    return json({ total }, 200, readVisitorId(request) ? null : crypto.randomUUID())
  } catch {
    return json({ error: 'unavailable' }, 503)
  }
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return json({ error: 'origin' }, 403)
  }
  const type = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase()
  if (type !== 'application/json') return json({ error: 'content_type' }, 415)

  const payload = await request.json().catch(() => null)
  if (!allowedAssets.has(payload?.asset)) return json({ error: 'asset' }, 400)
  const visitorId = readVisitorId(request)
  if (!visitorId) return json({ error: 'visitor_required' }, 428)

  try {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(visitorId))
    const visitorHash = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
    const [, count] = await env.DOWNLOAD_STATS.batch([
      env.DOWNLOAD_STATS.prepare('INSERT OR IGNORE INTO website_download_visitors (id) VALUES (?)').bind(visitorHash),
      env.DOWNLOAD_STATS.prepare(selectTotal),
    ])
    const total = count.results?.[0]?.total
    if (!Number.isSafeInteger(total) || total < 0) return json({ error: 'unavailable' }, 503)
    return json({ total }, 200, visitorId)
  } catch {
    return json({ error: 'unavailable' }, 503)
  }
}
