import { release } from '../_windows.js'

// The desktop updater accepts only same-origin downloads and verifies the entire SHA-256.
export async function onRequest({ request, params }) {
  const method = request.method
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
  }
  const asset = release.assets.find(item => item.name === params.filename)
  if (!asset) return new Response(null, { status: 404 })

  const etag = '"' + asset.digest + '"'
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Content-Disposition': 'attachment; filename="' + asset.name + '"',
    'Content-Length': String(asset.size),
    'Content-Type': asset.name.endsWith('.sha256') ? 'text/plain; charset=utf-8' : 'application/octet-stream',
    'ETag': etag,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=3600, immutable',
  })
  const upstream = new Headers({ 'Accept-Encoding': 'identity', 'User-Agent': 'Agent-Pi-DSH-updates' })
  const range = request.headers.get('Range')
  const ifRange = request.headers.get('If-Range')
  if (method === 'GET' && (!ifRange || ifRange === etag) && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
    upstream.set('Range', range)
  }
  const origin = 'https://github.com/xiangxin2021cn/agent-pi-dsh/releases/download/'
  const unavailable = () => new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  try {
    const options = { method, redirect: 'manual', headers: upstream }
    const redirect = await fetch(origin + release.tag_name + '/' + asset.name, options)
    const url = new URL(redirect.headers.get('Location'))
    if (redirect.status !== 302 || url.origin !== 'https://release-assets.githubusercontent.com') return unavailable()
    const result = await fetch(url, options)
    const length = Number(result.headers.get('Content-Length'))
    if (result.status === 416 && upstream.has('Range')) {
      return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + asset.size } })
    }
    if (result.status === 206 && upstream.has('Range')) {
      const partial = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(result.headers.get('Content-Range'))
      if (!partial || Number(partial[3]) !== asset.size || Number(partial[2]) >= asset.size ||
          length < 1 || length !== Number(partial[2]) - Number(partial[1]) + 1) return unavailable()
      headers.set('Content-Length', String(length))
      headers.set('Content-Range', partial[0])
    } else if (result.status !== 200 || length !== asset.size) {
      return unavailable()
    }
    return new Response(result.body, { status: result.status, headers })
  } catch {
    return unavailable()
  }
}
