import { execFile } from 'node:child_process'
import { existsSync, realpathSync, statSync } from 'node:fs'
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const executable = fileURLToPath(new URL('../lib/cad-native/AgentPiCadNative.exe', import.meta.url))
const exec = promisify(execFile)

function inside(root: string, path: string) {
  const rel = relative(root, path)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

/** Check both the named path and the existing target before opening a CAD file or cache. */
export function scopedCadPath(cwd: string, path: string, mustExist = true): string {
  if (!cwd || !isAbsolute(cwd) || !statSync(cwd).isDirectory()) throw new Error('CAD 读取需要实际会话工作目录。')
  if (!path || path.includes('\0')) throw new Error('需要有效 CAD 文件路径。')
  const root = realpathSync(cwd), lexical = resolve(cwd, path)
  // A second pass may receive the canonical path returned on the first
  // read (for example /private/var/... for a macOS /var/... session).
  // Both spellings still have to pass the resolved ancestor check below.
  if (!inside(resolve(cwd), lexical) && !inside(root, lexical)) throw new Error('CAD 文件必须位于实际会话工作目录内。')
  let ancestor = lexical
  while (!existsSync(ancestor)) {
    if (mustExist) throw new Error('CAD 文件不存在。')
    const next = dirname(ancestor)
    if (next === ancestor) throw new Error('CAD 路径不存在。')
    ancestor = next
  }
  const actual = realpathSync(ancestor)
  if (!inside(root, actual)) throw new Error('CAD 路径通过符号链接越出了会话工作目录。')
  return mustExist ? actual : lexical
}

export function nativeCadAvailable(): boolean {
  return process.platform === 'win32' && existsSync(executable)
}

export async function runNativeCad(mode: '--svg' | '--records' | '--embedded', source: string, handle?: string) {
  if (!nativeCadAvailable()) throw new Error('本机构建缺少 CAD 原生读取器。')
  const extension = extname(source).toLowerCase()
  const limit = extension === '.dxf' && mode === '--svg' ? 128 : 64
  const file = statSync(source)
  if ((extension !== '.dwg' && !(mode === '--svg' && extension === '.dxf')) ||
      !file.isFile() || file.size > limit * 1024 * 1024) {
    throw new Error(`无法读取这张图纸。当前操作的文件上限为 ${limit} MiB。`)
  }
  let result
  try {
    const args = mode === '--embedded' ? [mode, handle || '', source] : [mode, source]
    result = await exec(executable, args, {
      encoding: 'buffer',
      timeout: 180_000,
      maxBuffer: 128 * 1024 * 1024,
      windowsHide: true,
    })
  } catch (error) {
    const detail = (error as { stderr?: Buffer }).stderr?.toString('utf8').trim()
    throw new Error(detail?.slice(0, 600) || 'CAD 原生读取失败或超过本地读取预算。')
  }
  if (result.stdout.length === 0) throw new Error('CAD 原生读取器未返回数据。')
  return result
}
