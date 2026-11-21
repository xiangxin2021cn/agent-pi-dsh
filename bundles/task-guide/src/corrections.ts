import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { diff } from 'node:util'
import type { CorrectionLocation, OfficeCorrection, ProfessionalTask } from '../../../packages/professional-tasks/types.ts'
import { inspectOfficeZip } from '../../tender-host/src/deliverable-format.ts'
import { extractParagraphs } from '../../tender-host/src/office-preview.ts'
import { readUniverWorkbookParts, type UniverCell, type UniverWorkbookData } from '../../tender-host/src/univer-workbook.ts'

const sha = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const snippet = (text: string) => Array.from(text).slice(0, 160).join('')
const LOCATION_LIMIT = 128

function officeContent(bytes: Buffer, name: string) {
  const parts = inspectOfficeZip(bytes)
  const ext = extname(name).toLowerCase()
  if (!parts.has('[Content_Types].xml')) throw new Error('无法识别 Office 文件。')
  if (ext === '.docx' && parts.has('word/document.xml')) {
    const body = /<w:body(?=[\s>])[^>]*>([\s\S]*?)<\/w:body>/.exec(parts.get('word/document.xml')!.toString('utf8'))
    if (!body) throw new Error('无法定位 Word 主文档正文。')
    return { paragraphs: extractParagraphs(body[1]) }
  }
  if (ext === '.xlsx' && parts.has('xl/workbook.xml')) return { workbook: readUniverWorkbookParts(parts, basename(name), true) }
  throw new Error('本次修改定位支持已登记的 DOCX 和 XLSX 成果。')
}

function cellAddress(row: string, column: string) {
  let n = Number(column) + 1, letters = ''
  while (n) { letters = String.fromCharCode(65 + (n - 1) % 26) + letters; n = Math.floor((n - 1) / 26) }
  return letters + (Number(row) + 1)
}

function sheetCells(workbook: UniverWorkbookData) {
  return new Map(workbook.sheetOrder.map(id => {
    const sheet = workbook.sheets[id], cells = new Map<string, UniverCell>()
    for (const [r, row] of Object.entries(sheet.cellData)) for (const [c, cell] of Object.entries(row)) {
      const value = cell.f ?? cell.v
      if (value !== '' && value !== undefined) cells.set(cellAddress(r, c), cell)
    }
    return [sheet.name, cells] as const
  }))
}

function changedLocations(old: ReturnType<typeof officeContent>, next: ReturnType<typeof officeContent>) {
  const locations: CorrectionLocation[] = [], unlocatedChanges: string[] = []
  let count = 0
  const add = (location: CorrectionLocation) => { count++; if (locations.length < LOCATION_LIMIT) locations.push(location) }
  if (old.paragraphs && next.paragraphs) {
    const a = old.paragraphs, b = next.paragraphs
    let start = 0, endA = a.length, endB = b.length
    while (start < endA && start < endB && a[start] === b[start]) start++
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
    if ((endA - start) * (endB - start) > 16_000_000) {
      unlocatedChanges.push('正文变化范围较大，未逐段匹配。')
    } else {
      let position = start, removed = 0, inserted = 0, deletions = 0
      const settle = () => { deletions += Math.max(0, removed - inserted); removed = 0; inserted = 0 }
      // Node's diff uses +1 for a value in its first argument, -1 for the second.
      for (const [op, text] of diff(b.slice(start, endB), a.slice(start, endA))) {
        if (op === 0) { settle(); position++ }
        else if (op === 1) { inserted++; add({ kind: 'paragraph', paragraph: ++position, text: snippet(text) }) }
        else removed++
      }
      settle()
      if (deletions) unlocatedChanges.push(`旧版有 ${deletions} 个段落已删除，新版没有对应段落。`)
    }
  } else if (old.workbook && next.workbook) {
    const before = sheetCells(old.workbook), after = sheetCells(next.workbook)
    for (const [sheet, cells] of after) {
      const previous = before.get(sheet)
      for (const [cell, current] of cells) {
        const prior = previous?.get(cell)
        if (prior && current.f === prior.f && (current.f || (current.t === prior.t && current.v === prior.v))) continue
        add({ kind: 'cell', sheet, cell, text: snippet(String(current.f ?? current.v)) })
      }
      if (previous) for (const cell of previous.keys()) if (!cells.has(cell)) add({ kind: 'cell', sheet, cell, text: '', change: 'cleared' })
    }
    for (const sheet of before.keys()) if (!after.has(sheet)) unlocatedChanges.push(`旧版工作表「${sheet}」在新版中已无同名工作表。`)
  } else throw new Error('修改前后的 Office 文件类型不一致。')
  if (count > locations.length) unlocatedChanges.push(`共有 ${count} 个变更位置，列出前 ${locations.length} 个。`)
  if (!count && !unlocatedChanges.length) unlocatedChanges.push('文件字节已变化；未发现可定位的正文段落或工作表单元格内容变化。')
  return { locations, unlocatedChanges }
}

async function readOffice(agent: any, path: string, signal?: AbortSignal) {
  const fs = agent.ctx?.get?.('fs')
  if (!fs) throw new Error('当前主会话没有可用的文件读取能力。')
  const cwd = agent.session.header.cwd
  const [workspace, target] = await Promise.all([fs.resolve(cwd, { cwd, signal }), fs.resolve(path, { cwd, signal })])
  if (!fs.contains(workspace, target)) throw new Error('此成果位于原任务工作区之外。')
  const bytes = Buffer.from(await fs.readBytes(target, signal, 32 * 1024 * 1024))
  return { bytes, hash: sha(bytes), targetKey: target.targetKey, displayPath: target.displayPath }
}

export async function inspectCorrectionFile(agent: any, path: unknown, signal?: AbortSignal) {
  if (typeof path !== 'string' || !/\.(docx|xlsx)$/i.test(path)) throw new Error('register_deliverable 需要 input.path 指向现有 DOCX 或 XLSX 文件。')
  const file = await readOffice(agent, path, signal)
  officeContent(file.bytes, path)
  return { id: 'office-' + sha(file.targetKey), path: String(file.displayPath), title: basename(path) }
}

export function createCorrectionTracker(home: string, read: (id: string) => ProfessionalTask, save: (state: ProfessionalTask, rows: OfficeCorrection[], summary: string) => void) {
  const root = join(home, 'agent-pi', 'professional-tasks', 'correction-baselines')
  const baseline = (row: OfficeCorrection) => {
    if (!/^[a-f0-9]{64}$/.test(row.id) || !/^[a-f0-9]{64}$/.test(row.beforeSha256)) throw new Error('修改基线标识无效。')
    if (row.baselineId && !/^[a-f0-9-]{36}$/.test(row.baselineId)) throw new Error('修改基线标识无效。')
    return join(root, [row.id, row.beforeSha256, row.baselineId].filter(Boolean).join('.'))
  }
  const owner = (agent: any) => {
    const state = read(agent.session.id)
    if (state.sessionId !== agent.session.id || agent.session.header?.origin === 'subagent') throw new Error('修改定位仅供成果所属主会话使用。')
    return state
  }
  const registered = (state: ProfessionalTask, id: string) => {
    const row = state.deliverables.find(item => item.id === id)
    if (!row?.path || !/\.(docx|xlsx)$/i.test(row.path)) throw new Error('请先登记当前任务的 DOCX 或 XLSX 成果。')
    return row
  }
  const write = async (agent: any, input: any, begin: boolean, signal?: AbortSignal) => {
    const state = owner(agent), rows = state.officeCorrections || []
    const message = state.directives.find(row => row.kind === 'request' && row.source === 'user' && row.messageId === state.latestMessageId && row.text === state.latestRequest)
    if (!message) throw new Error('需要当前主会话中的真实用户要求。')
    const source = registered(state, input?.deliverableId)
    const output = registered(state, input.outputDeliverableId || source.id)
    if (extname(source.path).toLowerCase() !== extname(output.path).toLowerCase()) throw new Error('新版成果须沿用原件的文件格式。')
    const id = sha(JSON.stringify([state.sessionId, message.messageId, source.id, output.id]))
    if (input.receiptId !== undefined && input.receiptId !== id) throw new Error('修改记录与当前用户要求或成果不匹配。')
    const row = rows.find(item => item.id === id)
    if (row && (row.path !== output.path || row.sourcePath !== source.path)) throw new Error('原先登记的成果路径已改变，请重新核对。')
    if (row && (begin || row.afterSha256)) return { receiptId: id, beforeSha256: row.beforeSha256, ...(row.afterSha256 ? { receipt: row } : {}) }
    if (!begin && !row) throw new Error('没有修改前的宿主基线，不能追认本次变更。')
    const current = await readOffice(agent, output.path, signal)
    if (source.id !== output.id) {
      const original = await readOffice(agent, source.path, signal)
      if (original.targetKey === current.targetKey || original.hash !== (row?.beforeSha256 || current.hash)) throw new Error('另存版必须先与原件字节相同，修改期间保留原件。')
    }
    const content = officeContent(current.bytes, output.path)
    signal?.throwIfAborted()
    // Independent files often finish their asynchronous reads in one batch. Merge into
    // the latest ledger revision, while preserving the request and both artifact bindings.
    const freshState = owner(agent)
    if (freshState.latestMessageId !== message.messageId || freshState.latestRequest !== message.text) throw new Error('用户要求已更新，请核对当前要求。')
    if (registered(freshState, source.id).path !== source.path || registered(freshState, output.id).path !== output.path) throw new Error('成果登记路径已更新。')
    const freshRows = freshState.officeCorrections || [], freshRow = freshRows.find(item => item.id === id)
    if (freshRow && (begin || freshRow.afterSha256)) return { receiptId: id, beforeSha256: freshRow.beforeSha256, ...(freshRow.afterSha256 ? { receipt: freshRow } : {}) }
    if (!begin && (!freshRow || freshRow.baselineId !== row!.baselineId || freshRow.beforeSha256 !== row!.beforeSha256)) throw new Error('修改前基线已更新，请核对当前成果。')
    if (begin) {
      const prepared: OfficeCorrection = { id, sessionId: state.sessionId, messageId: message.messageId, request: message.text, taskRevision: state.revision, sourceDeliverableId: source.id, sourcePath: source.path, deliverableId: output.id, path: output.path, title: output.title, beforeSha256: current.hash, baselineId: randomUUID(), locations: [], unlocatedChanges: [] }
      const file = baseline(prepared)
      mkdirSync(root, { recursive: true })
      const keep = freshRows.filter(item => item.afterSha256 || item.messageId === message.messageId)
      try {
        writeFileSync(file, current.bytes, { flag: 'wx', mode: 0o600 })
        save(freshState, [...keep, prepared], '已记录修改前的 Office 成果版本')
      } catch (error) {
        // An overlapping begin can win the task revision. Each attempt owns a distinct file.
        const fresh = read(state.sessionId), winner = fresh.officeCorrections?.find(item => item.id === id)
        if (winner?.baselineId !== prepared.baselineId) rmSync(file, { force: true })
        if (fresh.latestMessageId === message.messageId && winner?.sourcePath === source.path && winner.path === output.path) {
          return { receiptId: id, beforeSha256: winner.beforeSha256, ...(winner.afterSha256 ? { receipt: winner } : {}) }
        }
        throw error
      }
      for (const abandoned of freshRows.filter(item => !keep.includes(item))) rmSync(baseline(abandoned), { force: true })
      return { receiptId: id, beforeSha256: prepared.beforeSha256 }
    }
    try {
      const previous = readFileSync(baseline(row!))
      if (sha(previous) !== row!.beforeSha256) throw new Error('修改前的文件快照未通过哈希校验。')
      if (current.hash === row!.beforeSha256) throw new Error('实际成果与修改前相同，尚无可登记的变化。')
      const { baselineId: _baselineId, ...binding } = row!
      const receipt = { ...binding, ...changedLocations(officeContent(previous, source.path), content), afterSha256: current.hash }
      save(freshState, freshRows.map(item => item.id === id ? receipt : item), '已核对用户修改意见对应的新成果与具体位置')
      rmSync(baseline(row!), { force: true })
      return { receiptId: id, receipt }
    } catch (error) {
      const fresh = read(state.sessionId), winner = fresh.officeCorrections?.find(item => item.id === id)
      if (fresh.latestMessageId === message.messageId && winner?.afterSha256 === current.hash) return { receiptId: id, receipt: winner }
      throw error
    }
  }
  const open = async (agent: any, id: string | null, index: string | null, view: boolean) => {
    const state = owner(agent), row = state.officeCorrections?.find(item => item.id === id && item.sessionId === state.sessionId)
    if (!row?.afterSha256 || !index || !/^\d+$/.test(index) || !row.locations[Number(index)]) throw new Error('当前会话没有这个修改位置。')
    if (registered(state, row.deliverableId).path !== row.path) throw new Error('登记成果的路径已变更。')
    const file = await readOffice(agent, row.path)
    if (file.hash !== row.afterSha256) throw new Error('成果已再次变化，此处位置属于旧版本。')
    const fresh = read(state.sessionId)
    if (registered(fresh, row.deliverableId).path !== row.path) throw new Error('读取期间成果登记已变化。')
    const location = row.locations[Number(index)], content = view ? officeContent(file.bytes, row.path) : undefined
    if (location.kind === 'cell' && location.change === 'cleared' && content?.workbook) {
      const sheet = Object.values(content.workbook.sheets).find(item => item.name === location.sheet)
      const ref = /^([A-Z]+)(\d+)$/.exec(location.cell)
      if (sheet && ref) {
        const column = Array.from(ref[1]).reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
        sheet.columnCount = Math.max(sheet.columnCount, column)
        sheet.rowCount = Math.max(sheet.rowCount, Number(ref[2]))
      }
    }
    return { sessionId: state.sessionId, cwd: agent.session.header.cwd, path: row.path, deliverableId: row.deliverableId, sha256: file.hash, location, ...content }
  }
  return { write, open }
}
