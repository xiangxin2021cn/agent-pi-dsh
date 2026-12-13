import { readFileSync } from 'node:fs'
import { parseCadDxf, transformPoint } from '../../../packages/engineering-cad/index.ts'
import type { CadInstance, CadPoint, CadRecord } from '../../../packages/engineering-cad/index.ts'
import { cadLibrary, readCadDrawing, scopedCadPath } from './reader.ts'

const units = { mm: .001, cm: .01, m: 1, in: .0254, ft: .3048 }
const tolerance = 1e-6 // metres
type Feature = { ref: string; layer: string; label?: string; x: number; y: number; z?: number; length: number; width: number; angle: number }
type Edge = { a: CadPoint; b: CadPoint; ref: string; layer: string }
const pointKey = (p: CadPoint) => [p.x, p.y, p.z].map(v => Math.round(v / tolerance)).join(',')
const finite = (p: CadPoint) => [p.x, p.y, p.z].every(Number.isFinite)

function rectangle(points: CadPoint[], ref: string, layer: string) {
  const [a, b, c, d] = points
  if (points.length !== 4 || points.some(p => !finite(p) || Math.abs(p.z - a.z) > tolerance)) return
  const ux = b.x - a.x, uy = b.y - a.y, vx = d.x - a.x, vy = d.y - a.y
  const u = Math.hypot(ux, uy), v = Math.hypot(vx, vy)
  if (!Number.isFinite(u * v) || Math.min(u, v) <= tolerance || Math.abs(ux * vx + uy * vy) > 1e-6 * u * v ||
      Math.hypot(c.x - d.x - ux, c.y - d.y - uy) > tolerance) return

  // Keep the actual corner as IFC origin, including clockwise and reflected block instances.
  const reversed = ux * vy - uy * vx < 0
  const ccw = reversed ? [a, d, c, b] : points
  let i = (reversed ? v < u : u < v) ? 1 : 0
  const dx = ccw[i + 1].x - ccw[i].x, dy = ccw[i + 1].y - ccw[i].y
  const horizontal = Math.abs(dy) < 1e-10 * Math.abs(dx)
  if (horizontal ? dx < 0 : dy < 0) i += 2
  const origin = ccw[i], next = ccw[(i + 1) % 4]
  const angle = horizontal ? 0 : Math.atan2(next.y - origin.y, next.x - origin.x) * 180 / Math.PI
  return { ref, layer, x: origin.x, y: origin.y, length: Math.max(u, v), width: Math.min(u, v), angle, z: a.z }
}

function outline(records: CadRecord[], ordinal: number) {
  const row = records[ordinal]
  if (row.type === 'LWPOLYLINE') {
    const vertices = row.geometry.vertices as (CadPoint & { bulge: number })[]
    if (!row.geometry.closed || vertices.length !== row.geometry.declaredVertices || vertices.some(v => v.bulge !== 0) ||
        row.pairs.filter(pair => pair.code === 20).length !== vertices.length) return
    return vertices
  }
  if (row.type !== 'POLYLINE') return
  const flags = Number(row.geometry.flags)
  if (!(flags & 1) || flags & (2 | 4 | 16 | 32 | 64)) return // Ignore fitted curves and meshes.
  const normal = row.geometry.extrusion as CadPoint
  if (normal.x !== 0 || normal.y !== 0 || normal.z !== 1) return
  const vertices: CadPoint[] = []
  for (let i = ordinal + 1; records[i]?.type === 'VERTEX'; i++) {
    const vertex = records[i], point = vertex.points.find(p => p.code === 10)
    if (!point || !vertex.pairs.some(pair => pair.code === 20) || vertex.geometry.bulge !== 0 || vertices.length >= 5) return
    vertices.push(point.value)
    if (records[i + 1]?.type === 'SEQEND') return vertices
  }
}

// A frame requires four actual edges on the same layer in the same placement.
function* frames(edges: Edge[]) {
  const links = new Map<string, Map<string, Edge>>()
  function connect(a: CadPoint, b: CadPoint, edge: Edge) {
    const key = pointKey(a)
    if (!links.has(key)) links.set(key, new Map())
    links.get(key)!.set(pointKey(b), edge)
  }
  for (const edge of edges) {
    connect(edge.a, edge.b, edge)
    connect(edge.b, edge.a, edge)
  }
  for (const edge of edges) {
    let { a, b } = edge
    if (links.get(pointKey(b))!.size > links.get(pointKey(a))!.size) [a, b] = [b, a]
    for (const side of links.get(pointKey(b))!.values()) {
      if (side.ref <= edge.ref) continue
      const c = pointKey(side.a) === pointKey(b) ? side.b : side.a
      const d = { x: a.x + c.x - b.x, y: a.y + c.y - b.y, z: a.z }
      const back = links.get(pointKey(c))?.get(pointKey(d)), end = links.get(pointKey(d))?.get(pointKey(a))
      if (!back || !end || back.ref <= edge.ref || end.ref <= edge.ref) continue
      const box = rectangle([a, b, c, d], [edge, side, back, end].map(e => e.ref).join('+'), edge.layer)
      if (box) yield box
    }
  }
}

export async function readCadFeatures(cwd: string, sourcePath: string, options: { unit?: keyof typeof units } = {}) {
  const { source, index, disk } = await readCadDrawing(cwd, sourcePath)
  const scale = options.unit && options.unit !== index.units.name ? units[options.unit] : index.units.metresPerUnit
  if (!Number.isFinite(scale) || !scale) throw new Error('CAD 图纸单位未明确，请指定 mm、cm、m、in 或 ft 后再建模。')
  const unit = options.unit || Object.entries(units).find(([, factor]) => factor === scale)?.[0] || index.units.name
  const warnings = [...new Map(index.issues.map(issue => [issue.code, issue.message])).values()]
  if (options.unit && scale !== index.units.metresPerUnit) warnings.push(`使用指定单位 ${unit}，图头单位为 ${index.units.name}，请核对尺寸。`)

  // Disk indexes omit in-memory records. Reuse their size-bounded, verified geometry projection.
  const data = disk ? await parseCadDxf(readFileSync(scopedCadPath(cwd, disk.source.projection.path)), cadLibrary) : index
  if (disk && data.sourceHash !== disk.source.projection.sha256) throw new Error('CAD 几何索引已变化，请重新读取原图。')
  const boxes: (Feature & { z: number })[] = [], labels: (CadPoint & { text: string })[] = []
  const groups = new Map<string, Edge[]>()
  const place = (instance: CadInstance, point: CadPoint) => {
    const p = transformPoint(instance.geometryTransform, point)
    return { x: p.x * scale, y: p.y * scale, z: p.z * scale }
  }
  for (const instance of data.instances) {
    if (instance.space !== 'model') continue
    const ordinal = Number(instance.recordId.slice(7)), row = data.records[ordinal]
    const ref = instance.handle ? `${instance.handle}@${instance.id}` : instance.id
    if (row.text && ['TEXT', 'MTEXT', 'ATTRIB'].includes(row.type)) {
      const point = row.points.find(p => p.code === 10), text = row.text.trim()
      if (point && text && text.length <= 96 && row.pairs.some(p => p.code === 20)) labels.push({ ...place(instance, point.value), text })
    } else if (boxes.length > 500) continue
    else if (row.type === 'LINE' && [10, 20, 11, 21].every(code => row.pairs.some(p => p.code === code))) {
      const a = place(instance, row.geometry.start as CadPoint), b = place(instance, row.geometry.end as CadPoint)
      if (!finite(a) || !finite(b) || Math.abs(a.z - b.z) > tolerance || pointKey(a) === pointKey(b)) continue
      const key = JSON.stringify([instance.layer, ...instance.path.slice(0, -1)])
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push({ a, b, ref, layer: instance.layer })
    } else {
      const vertices = outline(data.records, ordinal)
      if (!vertices || vertices.length < 4 || vertices.length > 5) continue
      const points = vertices.map(p => place(instance, p))
      if (points.length === 5 && pointKey(points[0]) === pointKey(points[4])) points.pop()
      const box = rectangle(points, ref, instance.layer)
      if (box) boxes.push(box)
    }
  }
  outer: for (const group of groups.values()) {
    if (boxes.length > 500) break
    if (group.length < 4) continue
    for (const box of frames(group)) {
      boxes.push(box)
      if (boxes.length > 500) break outer
    }
  }
  if (boxes.length > 500) warnings.push('矩形候选超过 500 个，仅返回前 500 个。')
  const features = boxes.slice(0, 500).map(({ z, ...box }): Feature => {
    const angle = box.angle * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle)
    let nearest = Infinity
    for (const label of labels) {
      if (Math.abs(label.z - z) > tolerance) continue
      const x = label.x - box.x, y = label.y - box.y
      const u = x * cos + y * sin, v = y * cos - x * sin
      if (u < -tolerance || v < -tolerance || u > box.length + tolerance || v > box.width + tolerance) continue
      const distance = Math.hypot(u - box.length / 2, v - box.width / 2)
      if (distance < nearest) { nearest = distance; box.label = label.text }
    }
    return z ? { ...box, z } : box
  })
  return { source: { path: source.path, sha256: source.sha256, unit }, features, warnings }
}
