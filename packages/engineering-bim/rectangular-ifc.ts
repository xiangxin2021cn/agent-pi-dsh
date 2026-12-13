import { createHash } from 'node:crypto'
import type { BimComponent } from './types.ts'

const types = new Set<BimComponent['type']>(['IfcWall', 'IfcColumn', 'IfcFooting', 'IfcMember', 'IfcBeam', 'IfcSlab', 'IfcBuildingElementProxy'])
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$'

function label(value: string, limit = 255) {
  if (typeof value !== 'string' || !value.trim() || [...value].length > limit || /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value)) {
    throw new Error(`IFC 文本必须为 1 至 ${limit} 个可打印字符。`)
  }
  const escaped = value.replaceAll("'", "''").replace(/[^\x20-\x7e]|\\/gu, char => {
    const code = char.codePointAt(0)!, width = code > 0xffff ? 4 : 2
    return `\\X${width}\\${code.toString(16).toUpperCase().padStart(width * 2, '0')}\\X0\\`
  })
  return `'${escaped}'`
}

// STEP real literals require a decimal point, including before an exponent.
const real = (v: number) => String(v).toUpperCase().replace(/^(-?\d+)(?=E|$)/, '$1.')

export function rectangularIfc(projectName: string, components: BimComponent[]): string {
  const name = label(projectName)
  if (!Array.isArray(components) || !components.length || components.length > 500) throw new Error('IFC 需要 1 至 500 个已确认构件。')
  const lines: string[] = []
  const add = (entity: string) => {
    const ref = `#${lines.length + 1}`
    lines.push(`${ref}=${entity};`)
    return ref
  }
  const guid = (role: string, id = '') => {
    const hash = createHash('sha256').update(JSON.stringify([projectName, role, id])).digest('hex')
    let n = BigInt('0x' + hash.slice(0, 32)), result = ''
    for (let i = 0; i < 22; i++, n >>= 6n) result = alphabet[Number(n & 63n)] + result
    return `'${result}'`
  }
  const axis = add('IFCDIRECTION((0.,0.,1.))')
  const origin = add('IFCCARTESIANPOINT((0.,0.,0.))')
  const world = add(`IFCAXIS2PLACEMENT3D(${origin},$,$)`)
  const context = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-7,${world},$)`)
  const units = [add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'), add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')]
  const assignment = add(`IFCUNITASSIGNMENT((${units.join(',')}))`)
  const project = add(`IFCPROJECT(${guid('project')},$,${name},$,$,$,$,(${context}),${assignment})`)
  const sitePlacement = add(`IFCLOCALPLACEMENT($,${world})`)
  const buildingPlacement = add(`IFCLOCALPLACEMENT(${sitePlacement},${world})`)
  const storeyPlacement = add(`IFCLOCALPLACEMENT(${buildingPlacement},${world})`)
  const site = add(`IFCSITE(${guid('site')},$,'Site',$,$,${sitePlacement},$,$,.ELEMENT.,$,$,$,$,$)`)
  const building = add(`IFCBUILDING(${guid('building')},$,'Building',$,$,${buildingPlacement},$,$,.ELEMENT.,$,$,$)`)
  const storey = add(`IFCBUILDINGSTOREY(${guid('storey')},$,'Level',$,$,${storeyPlacement},$,$,.ELEMENT.,0.)`)
  for (const [parent, child] of [[project, site], [site, building], [building, storey]]) {
    add(`IFCRELAGGREGATES(${guid('aggregate', child)},$,$,$,${parent},(${child}))`)
  }
  const seen = new Set<string>()
  const products = components.map(part => {
    if (!types.has(part.type) || seen.has(part.id)) throw new Error('IFC 构件类型不受支持或编号重复。')
    seen.add(part.id)
    const tag = label(part.id), title = label(part.name)
    const evidence = part.sourceEvidence === undefined ? '$' : label(part.sourceEvidence, 1024)
    const { sizeMeters, positionMeters, rotationDegrees = 0 } = part
    for (const vector of [sizeMeters, positionMeters]) {
      if (!Array.isArray(vector) || vector.length !== 3 || [...vector].some(v => !Number.isFinite(v) || Math.abs(v) > 1e8)) {
        throw new Error('IFC 尺寸和坐标必须为三个有限的米制数值。')
      }
    }
    if (sizeMeters.some(v => v <= 0) || !Number.isFinite(rotationDegrees) || Math.abs(rotationDegrees) > 360) {
      throw new Error('IFC 尺寸必须为正，旋转角须在 ±360° 内。')
    }
    const [length, width, height] = sizeMeters
    const angle = rotationDegrees * Math.PI / 180
    const direction = add(`IFCDIRECTION((${real(Math.cos(angle))},${real(Math.sin(angle))},0.))`)
    const corner = add(`IFCCARTESIANPOINT((${positionMeters.map(real).join(',')}))`)
    const basis = add(`IFCAXIS2PLACEMENT3D(${corner},${axis},${direction})`)
    const placement = add(`IFCLOCALPLACEMENT(${storeyPlacement},${basis})`)
    // Rectangle profiles are centred. Offset the profile so placement stays at the rotated minimum corner.
    const centre = add(`IFCCARTESIANPOINT((${real(length / 2)},${real(width / 2)}))`)
    const offset = add(`IFCAXIS2PLACEMENT2D(${centre},$)`)
    const profile = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${offset},${real(length)},${real(width)})`)
    const solid = add(`IFCEXTRUDEDAREASOLID(${profile},${world},${axis},${real(height)})`)
    const body = add(`IFCSHAPEREPRESENTATION(${context},'Body','SweptSolid',(${solid}))`)
    const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${body}))`)
    const product = add(`${part.type.toUpperCase()}(${guid('product', part.id)},$,${title},${evidence},$,${placement},${shape},${tag},.NOTDEFINED.)`)
    const values = ['Length', 'Width', 'Height'].map((key, i) => add(`IFCQUANTITYLENGTH('${key}',$,$,${real(sizeMeters[i])},$)`))
    values.push(add(`IFCQUANTITYVOLUME('GrossVolume',$,$,${real(length * width * height)},$)`))
    const quantities = add(`IFCELEMENTQUANTITY(${guid('quantities', part.id)},$,'Rectangular quantities',$,$,(${values.join(',')}))`)
    add(`IFCRELDEFINESBYPROPERTIES(${guid('defines', part.id)},$,$,$,(${product}),${quantities})`)
    return product
  })
  add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid('contains')},$,$,$,(${products.join(',')}),${storey})`)
  return [
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('Rectangular components'),'2;1');",
    `FILE_NAME('model.ifc','${new Date().toISOString()}',('Agent Pi'),('Agent Pi'),'Agent Pi','Agent Pi','');`,
    "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n')
}
