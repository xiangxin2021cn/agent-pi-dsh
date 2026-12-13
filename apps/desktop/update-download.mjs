import { createHash, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

export const DOWNLOAD_PAGE = 'https://www.agent-pi.app/#download'
export const RELEASE_FEED = 'https://www.agent-pi.app/api/releases'
const DOWNLOAD_URL = 'https://www.agent-pi.app/downloads/'

export function officialInstaller(asset, filename) {
  if (!asset) return null
  const digest = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest)?.[1]?.toLowerCase()
  if (asset.name !== filename || asset.browser_download_url !== DOWNLOAD_URL + filename
    || !Number.isSafeInteger(asset.size) || asset.size < 1 || !digest) {
    throw new Error('官网更新清单缺少有效的安装包地址或校验值。')
  }
  return { assetName: filename, assetUrl: asset.browser_download_url, size: asset.size, sha256: digest }
}

export async function verifyInstaller(file, { size, sha256 }, signal) {
  try {
    const stats = await lstat(file)
    if (!stats.isFile() || !(size > 0) || stats.size !== size) return false
    if (!sha256) return true
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file, { signal })) hash.update(chunk)
    return hash.digest('hex') === sha256
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export async function downloadInstaller(info, dir, { signal, onProgress, fetcher = fetch }) {
  await mkdir(dir, { recursive: true })
  const file = join(dir, info.assetName)
  if (await verifyInstaller(file, info, signal)) return file
  const partial = file + '.' + randomBytes(8).toString('hex') + '.part'
  const headers = { 'user-agent': 'agent-pi-dsh-updater' }
  try {
    const response = await fetcher(info.assetUrl, {
      headers,
      signal,
      redirect: info.sha256 ? 'error' : 'follow',
    })
    if (!response.ok || !response.body) throw new Error('下载安装包失败（HTTP ' + response.status + '）。')
    const total = info.sha256 ? info.size : Number(response.headers.get('content-length')) || info.size
    const hash = info.sha256 ? createHash('sha256') : null
    let received = 0
    let lastReport = 0
    const counter = new Transform({
      transform(chunk, _encoding, callback) {
        received += chunk.length
        if (total > 0 && received > total) {
          callback(new Error('安装包大小超过更新清单中的记录。'))
          return
        }
        hash?.update(chunk)
        const now = Date.now()
        if (total > 0 && now - lastReport >= 250) {
          lastReport = now
          onProgress(received / total)
        }
        callback(null, chunk)
      },
    })
    await pipeline(Readable.fromWeb(response.body), counter, createWriteStream(partial, { flags: 'wx' }), { signal })
    if ((total > 0 && received !== total) || (hash && hash.digest('hex') !== info.sha256)) {
      throw new Error('安装包大小或 SHA-256 校验未通过。')
    }
    signal.throwIfAborted()
    await rm(file, { force: true })
    await rename(partial, file)
    return file
  } finally {
    await rm(partial, { force: true }).catch(() => {})
  }
}
