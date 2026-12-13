import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { TestContext } from 'node:test'
import { readCadFeatures } from '../src/drawing-features.ts'

function fixture(t: TestContext, entities: (string | number)[], units = 4, blocks: (string | number)[] = []) {
  const root = mkdtempSync(join(tmpdir(), 'cad-features-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const text = [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1027', 9, '$INSUNITS', 70, units, 0, 'ENDSEC',
    0, 'SECTION', 2, 'BLOCKS', ...blocks, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...entities, 0, 'ENDSEC', 0, 'EOF', ''].join('\n')
  writeFileSync(join(root, 'model.dxf'), text)
  return { root, sha256: createHash('sha256').update(text).digest('hex') }
}

const rectangle = [0, 'LWPOLYLINE', 5, 'A1', 8, '0', 90, 4, 70, 1,
  10, 0, 20, 0, 10, 0, 20, 200, 10, 3000, 20, 200, 10, 3000, 20, 0]

test('a rotated MINSERT preserves block origin, instance, layer, nearby label and original drawing hash', async t => {
  const f = fixture(t, [0, 'INSERT', 5, '11', 8, 'WALL', 2, 'W', 10, 2000, 20, 3000, 50, 90, 70, 2, 44, 5000], 4,
    [0, 'BLOCK', 2, 'W', 10, 1000, 20, 0, ...rectangle,
      0, 'TEXT', 5, 'A2', 1, 'W-01', 10, 1500, 20, 100, 40, 40, 0, 'ENDBLK'])
  const result = await readCadFeatures(f.root, 'model.dxf', {})
  assert.equal(result.source.sha256, f.sha256)
  assert.equal(result.source.unit, 'mm')
  assert.equal(result.features.length, 2)
  const [a, b] = result.features
  assert.match(a.ref, /A1/)
  assert.notEqual(a.ref, b.ref)
  assert.equal(a.layer, 'WALL')
  assert.equal(a.label, 'W-01')
  assert.ok(Math.abs(a.x - 2) < 1e-8 && Math.abs(a.y - 2) < 1e-8 && Math.abs(b.y - 7) < 1e-8)
  assert.ok(Math.abs(a.angle - 90) < 1e-8 && Math.abs(a.length - 3) < 1e-8 && Math.abs(a.width - .2) < 1e-8)
})

test('units are required, overriding the drawing scale is explicit, paper and curved/open outlines are ignored', async t => {
  const missing = fixture(t, rectangle, 0)
  await assert.rejects(readCadFeatures(missing.root, 'model.dxf', {}), /单位/)
  const result = await readCadFeatures(missing.root, 'model.dxf', { unit: 'cm' })
  assert.equal(result.features[0].length, 30)
  const f = fixture(t, [...rectangle, 42, .25, ...rectangle.slice(0, 9), 0, ...rectangle.slice(10), ...rectangle, 67, 1])
  const excluded = await readCadFeatures(f.root, 'model.dxf', { unit: 'ft' })
  assert.deepEqual(excluded.features, [])
  assert.ok(excluded.warnings.some(message => message.includes('ft')))
})

test('four separate lines and a legacy vertex sequence retain their source references', async t => {
  const lines = [[500, 0, 500, 400], [0, 0, 500, 0], [0, 400, 500, 400], [0, 400, 0, 0]]
  const f = fixture(t, [...lines.flatMap(([x, y, X, Y], i) => [0, 'LINE', 5, 'B' + i, 8, 'COLUMN', 10, x, 20, y, 30, 3800, 11, X, 21, Y, 31, 3800]),
    0, 'POLYLINE', 5, 'C0', 8, 'SLAB', 66, 1, 70, 1,
    ...[[10, 10], [6010, 10], [6010, 4010], [10, 4010]].flatMap(([x, y]) => [0, 'VERTEX', 10, x, 20, y]), 0, 'SEQEND',
    0, 'TEXT', 5, 'C1', 10, 50000, 20, 50000, 1, 'unrelated'])
  const { features } = await readCadFeatures(f.root, 'model.dxf', {})
  assert.equal(features.length, 2)
  const frame = features.find(feature => feature.layer === 'COLUMN')!
  for (let i = 0; i < 4; i++) assert.ok(frame.ref.includes('B' + i))
  assert.ok(Math.abs(frame.z! - 3.8) < 1e-8)
  assert.deepEqual([frame.x, frame.y, frame.length, frame.width, frame.angle], [0, 0, .5, .4, 0])
  assert.equal(frame.label, undefined)
  assert.equal(features.find(feature => feature.layer === 'SLAB')?.length, 6)
})

test('a reflected block keeps its original footprint and excludes skewed or tilted outlines', async t => {
  const f = fixture(t, [0, 'INSERT', 2, 'W', 41, -1, 50, 30,
    ...rectangle, 210, 0, 220, 1, 230, 1,
    ...rectangle.slice(0, -4), 10, 3200, 20, 0], 4, [0, 'BLOCK', 2, 'W', ...rectangle, 0, 'ENDBLK'])
  const { features } = await readCadFeatures(f.root, 'model.dxf', {})
  assert.equal(features.length, 1)
  const [box] = features
  assert.ok(Math.abs(box.angle - 30) < 1e-8)
  assert.ok(Math.abs(box.x + 3 * Math.cos(Math.PI / 6)) < 1e-8 && Math.abs(box.y + 1.5) < 1e-8)
})

test('feature limits are reported instead of silently dropping placement instances', async t => {
  const f = fixture(t, [0, 'INSERT', 2, 'W', 70, 501, 44, 5000], 4, [0, 'BLOCK', 2, 'W', ...rectangle, 0, 'ENDBLK'])
  const result = await readCadFeatures(f.root, 'model.dxf', {})
  assert.equal(result.features.length, 500)
  assert.ok(result.warnings.some(message => message.includes('500')))
})
