import { buildCadIndex } from '../../../packages/engineering-cad/index.ts'
import type { CadIssue, CadPair, CadRawRecord } from '../../../packages/engineering-cad/index.ts'

type Point = [number, number, number]
type Block = { name: string; handle: string; layout?: string; origin: Point; flags: number; externalReferencePath?: string }
type Header = {
  schema: string; units: number
  layers: Array<{ name: string; handle: string; flags: number; off: boolean; color: number }>
  blocks: Block[]
}
type NativeEntity = { type: string; handle: string; owner?: string; block: string; layer?: string; geometry: Geometry | null }
type Geometry = {
  start?: Point; end?: Point; center?: Point; normal?: Point; position?: Point; scale?: Point
  definition?: Point; textPosition?: Point; computedMeasurement?: number
  majorAxis?: Point; radiusRatio?: number; flags?: number; degree?: number; corners?: Point[]
  controlPoints?: Point[]; fitPoints?: Point[]; knots?: number[]; weights?: number[]
  radius?: number; startRadians?: number; endRadians?: number; rotationRadians?: number
  rows?: number; columns?: number; rowSpacing?: number; columnSpacing?: number; blockName?: string
  closed?: boolean; constantWidth?: number; elevation?: number
  vertices?: Array<{ x: number; y: number; bulge: number; startWidth: number; endWidth: number }>
  text?: string; value?: string; height?: number; style?: string; cachedGraphicsCount?: number
}

const pair = (code: number, value: unknown) => ({ code, value })
const point = (code: number, value?: Point): CadPair[] =>
  value ? [pair(code, value[0]), pair(code + 10, value[1]), pair(code + 20, value[2])] : []
const degrees = (radians?: number) => radians === undefined ? undefined : radians * 180 / Math.PI

function entityPairs(type: string, geometry: Geometry): CadPair[] {
  const normal = point(210, geometry.normal)
  switch (type) {
    case 'LINE':
      return [...point(10, geometry.start), ...point(11, geometry.end)]
    case 'ARC':
    case 'CIRCLE':
      return [...point(10, geometry.center), pair(40, geometry.radius), pair(50, degrees(geometry.startRadians)),
        pair(51, degrees(geometry.endRadians)), ...normal]
    case 'POINT':
      return [...point(10, geometry.position), ...normal]
    case 'ELLIPSE':
      return [...point(10, geometry.center), ...point(11, geometry.majorAxis), pair(40, geometry.radiusRatio),
        pair(41, geometry.startRadians), pair(42, geometry.endRadians), ...normal]
    case 'SPLINE':
      return [pair(70, geometry.flags), pair(71, geometry.degree), ...normal,
        ...(geometry.knots || []).map(knot => pair(40, knot)), ...(geometry.weights || []).map(weight => pair(41, weight)),
        ...(geometry.controlPoints || []).flatMap(value => point(10, value)), ...(geometry.fitPoints || []).flatMap(value => point(11, value))]
    case 'SOLID':
      return [...(geometry.corners || []).flatMap((value, index) => point(10 + index, value)), ...normal]
    case 'INSERT':
      return [pair(2, geometry.blockName), ...point(10, geometry.position), pair(41, geometry.scale?.[0]),
        pair(42, geometry.scale?.[1]), pair(43, geometry.scale?.[2]), pair(50, degrees(geometry.rotationRadians)),
        pair(70, geometry.columns), pair(71, geometry.rows), pair(44, geometry.columnSpacing), pair(45, geometry.rowSpacing), ...normal]
    case 'LWPOLYLINE':
      return [pair(70, Number(geometry.closed)), pair(90, geometry.vertices?.length), pair(38, geometry.elevation),
        pair(43, geometry.constantWidth), ...normal, ...(geometry.vertices || []).flatMap(vertex =>
          [pair(10, vertex.x), pair(20, vertex.y), pair(42, vertex.bulge), pair(40, vertex.startWidth), pair(41, vertex.endWidth)])]
    case 'DIMENSION':
      return [...point(10, geometry.definition), ...point(11, geometry.textPosition), ...normal, pair(70, geometry.flags),
        pair(1, geometry.text), pair(3, geometry.style)]
    default:
      return [...point(10, geometry.position), pair(1, geometry.value), pair(40, geometry.height), pair(7, geometry.style)]
  }
}

export function parseNativeCadRecords(text: string, sourceHash: string, parserWarnings = 0) {
  const lines = text.trimEnd().split('\n')
  const header = JSON.parse(lines.shift() || '{}') as Header
  if (header.schema !== 'agent-pi-dwg-records/v1' || !Array.isArray(header.layers) || !Array.isArray(header.blocks)) {
    throw new Error('CAD 原生读取器返回了未知的记录格式。')
  }
  const rows: CadRawRecord[] = [
    { type: 'SECTION', section: 'HEADER', pairs: [pair(9, '$INSUNITS'), pair(70, header.units)] },
  ]
  const blocks = new Map(header.blocks.map(block => [block.name, block]))
  for (const layer of header.layers) {
    rows.push({ type: 'LAYER', section: 'TABLES', pairs: [pair(2, layer.name), pair(5, layer.handle), pair(70, layer.flags),
      pair(62, (layer.off ? -1 : 1) * (layer.color || 7))] })
  }
  for (const block of header.blocks) {
    rows.push({ type: 'BLOCK_RECORD', section: 'TABLES', pairs: [pair(5, block.handle), pair(2, block.name)] })
    rows.push({ type: 'BLOCK', section: 'BLOCKS', pairs: [pair(2, block.name), pair(5, block.handle), pair(70, block.flags),
      pair(1, block.externalReferencePath), ...point(10, block.origin)] })
    if (block.layout) rows.push({ type: 'LAYOUT', section: 'OBJECTS', pairs: [pair(1, block.layout), pair(330, block.handle)] })
  }
  let unknownEntities = 0
  for (const line of lines) {
    const entity = JSON.parse(line) as NativeEntity
    if (!entity.handle || !entity.type || !blocks.has(entity.block)) throw new Error('CAD 原生实体缺少来源标识。')
    const block = blocks.get(entity.block)!
    const type = entity.type === 'MINSERT' ? 'INSERT' : entity.type
    const geometry = entity.geometry
    if (!geometry) unknownEntities++
    rows.push({
      type, section: 'BLOCKS', block: block.name, decoded: !!geometry,
      pairs: [pair(5, entity.handle), pair(330, entity.owner), pair(8, entity.layer), pair(410, block.layout),
        ...(geometry ? entityPairs(type, geometry) : [])].filter(item => item.value != null),
      ...(type === 'DIMENSION' ? { nativeGeometry: { computedMeasurement: geometry?.computedMeasurement, cachedGraphicsCount: geometry?.cachedGraphicsCount } } : {}),
    })
  }
  const issues: CadIssue[] = [{ code: 'dwg-native-coverage', message: '直接读取 DWG 原图；当前输出是结构与几何投影，需核对复杂实体、单位和专业工程量。' }]
  if (parserWarnings > 0) issues.push({ code: 'dwg-parser-warning', message: `ACadSharp 记录了 ${parserWarnings} 条 DWG 解析警告，需对照原图复核。` })
  return buildCadIndex(rows, {
    format: 'dwg', sourceHash, parser: { name: 'ACadSharp', version: '3.8.67', unknownEntities, unknownObjects: 0 },
    nativeComplete: unknownEntities === 0, issues, maxInstances: 200_000,
  })
}
