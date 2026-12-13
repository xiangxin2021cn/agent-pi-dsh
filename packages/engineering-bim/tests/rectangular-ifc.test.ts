import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { rectangularIfc } from '../rectangular-ifc.ts'
import type { BimComponent } from '../types.ts'

const types: BimComponent['type'][] = ['IfcWall', 'IfcColumn', 'IfcFooting', 'IfcMember', 'IfcBeam', 'IfcSlab', 'IfcBuildingElementProxy']
const components: BimComponent[] = types.map((type, index) => ({
  id: '构件-' + index, type, name: "墙'段\\A 📐", sourceEvidence: "图纸 A'1.dwg \\X2\\ layer=结构 handle=12AF",
  sizeMeters: [3, 2, 0.5], positionMeters: [index * 10 - 3, 7, 0.5], rotationDegrees: 90,
}))

test('IFC4 output is deterministic and cannot introduce STEP records through labels', () => {
  const text = rectangularIfc("图纸');ENDSEC;#", components)
  assert.equal(rectangularIfc("图纸');ENDSEC;#", components).split('\nDATA;')[1], text.split('\nDATA;')[1])
  assert.match(text, /^ISO-10303-21;/)
  assert.match(text, /FILE_SCHEMA\(\('IFC4'\)\)/)
  assert.equal(text.match(/=IFCEXTRUDEDAREASOLID\(/g)?.length, components.length)
  assert.equal(text.match(/^ENDSEC;$/gm)?.length, 2)
  assert.doesNotMatch(text, /[^\x20-\x7e\r\n]/)
})

test('lightweight export accepts 500 confirmed components and rejects 501', () => {
  const batch = Array.from({ length: 500 }, (_, i) => ({ ...components[0], id: String(i) }))
  assert.equal(rectangularIfc('A', batch).match(/=IFCWALL\(/g)?.length, 500)
  assert.throws(() => rectangularIfc('A', [...batch, components[0]]), /500/)
})

test('rejects invalid inputs before exporting', () => {
  const [part] = components
  assert.throws(() => rectangularIfc('A', []))
  assert.throws(() => rectangularIfc('A', [part, part]))
  for (const invalid of [
    { type: 'IfcOpeningElement' }, { type: 'IfcSlab);#11=IFCWALL(' }, { id: '' }, { name: 'X\nY' },
    { sizeMeters: [3, 0, 5] }, { sizeMeters: [3, -1, 5] }, { sizeMeters: [1, 2] }, { sizeMeters: [1, 2, Infinity] },
    { positionMeters: [NaN, 0, 1] }, { rotationDegrees: Infinity }, { sourceEvidence: 'a\0b' },
    { sourceEvidence: 'x'.repeat(1025) }, { sourceEvidence: '\ud800' },
  ]) assert.throws(() => rectangularIfc('A', [{ ...part, ...invalid } as BimComponent]))
})

test('IfcOpenShell validates IFC4, Unicode, IDs, metre units, local axes, dimensions and solid volumes', {
  skip: !process.env.AGENT_PI_BIM_PYTHON_PATH && 'Set AGENT_PI_BIM_PYTHON_PATH to a Python interpreter with IfcOpenShell',
}, () => {
  const projectName = "工程 A'1"
  const text = rectangularIfc(projectName, components)
  const reordered = rectangularIfc(projectName, [...components].reverse())
  const result = spawnSync(process.env.AGENT_PI_BIM_PYTHON_PATH!, ['-I', '-B', '-c', `
import ifcopenshell, ifcopenshell.geom, ifcopenshell.validate, json, sys, numpy as np
from ifcopenshell.util.element import get_psets
from ifcopenshell.util.placement import get_local_placement
from ifcopenshell.util.shape import get_volume
from ifcopenshell.util.unit import calculate_unit_scale
data = json.load(sys.stdin.buffer)
model, other = (ifcopenshell.file.from_string(data[key]) for key in ('text', 'reordered'))
assert model.schema_identifier == 'IFC4'
assert model.by_type('IfcProject')[0].Name == data['projectName']
assert calculate_unit_scale(model) == 1.
logger = ifcopenshell.validate.json_logger()
ifcopenshell.validate.validate(model, logger)
assert not logger.statements, logger.statements
parts = {e.Tag: e for e in model.by_type('IfcElement')}
assert len(parts) == len(data['components'])
for spec in data['components']:
    e = parts[spec['id']]
    assert e.is_a() == spec['type'] and e.Name == spec['name']
    assert e.Description == spec['sourceEvidence']
    assert other.by_guid(e.GlobalId).Tag == e.Tag
    m = get_local_placement(e.ObjectPlacement)
    np.testing.assert_allclose(m[:3,3], spec['positionMeters'])
    np.testing.assert_allclose(m[:3,0], [0,1,0], atol=1e-10)
    settings = ifcopenshell.geom.settings()
    settings.set('use-world-coords', True)
    shape = ifcopenshell.geom.create_shape(settings, e)
    vertices = np.asarray(shape.geometry.verts).reshape((-1,3)) - spec['positionMeters']
    np.testing.assert_allclose(vertices.min(0), [-2,0,0], atol=1e-8)
    np.testing.assert_allclose(vertices.max(0), [0,3,.5], atol=1e-8)
    qto, = get_psets(e, qtos_only=True).values()
    assert [qto[k] for k in ('Length','Width','Height')] == spec['sizeMeters']
    assert abs(get_volume(shape.geometry) - 3) < 1e-8 and qto['GrossVolume'] == 3
`], { input: JSON.stringify({ text, reordered, projectName, components }), encoding: 'utf8', timeout: 60000, windowsHide: true })
  assert.equal(result.status, 0, result.error?.message || result.stderr)
})
