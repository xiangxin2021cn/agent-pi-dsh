import assert from 'node:assert/strict'
import { test } from 'node:test'
import { transformPoint } from '../../../packages/engineering-cad/index.ts'
import { parseNativeCadRecords } from '../src/cad-native-index.ts'

test('native DWG projection preserves units, dimension coordinates, and block origin and placement', () => {
  const header = {
    schema: 'agent-pi-dwg-records/v1', units: 4,
    layers: [{ name: '0', handle: '3', flags: 0, color: 7 }],
    blocks: [
      { name: '*Model_Space', handle: '1', layout: 'Model', origin: [0, 0, 0], flags: 0 },
      { name: 'Foundation', handle: '2', origin: [1, 0, 0], flags: 0 },
    ],
  }
  const rows = [
    { type: 'INSERT', block: '*Model_Space', layer: 'FOUNDATION', handle: '10', owner: '1',
      geometry: { blockName: 'Foundation', position: [100, 200, 0], scale: [2, 2, 1],
        normal: [0, 0, 1], rotationRadians: Math.PI / 2, columns: 1, rows: 1 } },
    { type: 'LINE', block: 'Foundation', layer: '0', handle: '11', owner: '2',
      geometry: { start: [1, 0, 0], end: [4, 0, 0] } },
    { type: 'DIMENSION', block: '*Model_Space', layer: 'FOUNDATION', handle: '12', owner: '1',
      geometry: { definition: [103, 200, 0], textPosition: [101.5, 201, 0], computedMeasurement: 3 } },
    { type: 'OLE2FRAME', block: '*Model_Space', layer: 'FOUNDATION', handle: '13', owner: '1', geometry: null },
  ]
  const index = parseNativeCadRecords([header, ...rows].map(row => JSON.stringify(row)).join('\n'), 'fixture', 3)
  assert.equal(index.format, 'dwg')
  assert.equal(index.parser.version, '3.8.67')
  assert.equal(index.units.metresPerUnit, 0.001)
  assert.equal(index.inventory.byType.OLE2FRAME, 1)
  assert.equal(index.inventory.unknownRecords, 1)
  assert.equal(index.inventory.expansionComplete, true)
  assert.ok(index.issues.some(issue => issue.code === 'dwg-parser-warning'))
  const line = index.instances.find(instance => instance.handle === '11')!
  assert.equal(line.layer, 'FOUNDATION')
  assert.deepEqual(transformPoint(line.geometryTransform, { x: 1, y: 0, z: 0 }), { x: 100, y: 200, z: 0 })
  assert.deepEqual(transformPoint(line.geometryTransform, { x: 4, y: 0, z: 0 }), { x: 100, y: 206, z: 0 })
  const dim = index.records.find(record => record.handle === '12')!
  assert.equal(dim.geometry.computedMeasurement, 3)
  assert.equal(dim.dimension?.storedMeasurement, undefined)
  assert.deepEqual(dim.points[0].value, { x: 103, y: 200, z: 0 })
})
