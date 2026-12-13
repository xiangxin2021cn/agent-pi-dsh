import { createHash } from 'node:crypto'
import { createReadStream, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { BimComponent } from '../../../packages/engineering-bim/types.ts'

type Box = [number,number,number,number]
type Feature = {
  ref: string; layer?: string; label?: string; roi?: number[]
  x: number; y: number; z?: number; length: number; width: number; angle: number
}
type Source = { path: string; sha256: string; unit: string; page?: number; scale?: number }
type Item = Feature & { id: string; type: BimComponent['type']; name: string; height: number | null; z: number; status: 'pending'|'confirmed'|'excluded' }
type Draft = { version: number; source: Source; items: Item[]; manualRois: Box[]; revision: string; warnings: string[] }
const types = new Set(['IfcWall','IfcSlab','IfcBeam','IfcColumn','IfcFooting','IfcMember','IfcBuildingElementProxy'])
const allowed = /\.(dwg|dxf|pdf)$/i
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const within = (root: string, path: string) => {
  const rel = relative(root,path)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+sep)
}
const limit = 500
const number = (value: number) => Number.isFinite(value) && Math.abs(value) <= 100000
const positive = (value: number) => number(value) && value > 0
const round = (value: number) => Number(value.toFixed(9))
const clean = (v: string) => v.replace(/[\x00-\x1f\x7f]/g,' ').trim()
const volume = (item: Item) => item.status === 'confirmed' && item.height ? round(item.length*item.width*item.height) : 0

function modelPath(cwd: string, key: string) {
  const root = join(cwd,'Drawing Models'), folder = join(root,key)
  for (const dir of [root,folder]) {
    if (!existsSync(dir)) break
    if (lstatSync(dir).isSymbolicLink() || !lstatSync(dir).isDirectory() || realpathSync(dir) !== dir) throw new Error('模型结果目录不可使用重定向。')
  }
  return folder
}

function latest(folder: string): Draft | undefined {
  if (!existsSync(folder)) return
  const file = readdirSync(folder).filter(n=>/^model-\d{6}\.json$/.test(n)).sort().at(-1)
  if (!file) return
  const full = join(folder,file), info=lstatSync(full)
  if (!info.isFile() || info.size > 4*1024*1024) throw new Error('模型记录不可用。')
  const data=JSON.parse(readFileSync(full,'utf8'))
  const { revision, ...body } = data
  if (digest(body)!==revision || !Array.isArray(body.items)) throw new Error('已保存的构件证据与版本不一致，请复核。')
  return data
}

function manualBoxes(value: unknown): Box[] {
  if (!Array.isArray(value) || value.length>limit || !value.every(b=>Array.isArray(b) && b.length===4 && b.every(Number.isFinite)
    && b[0]>=0 && b[1]>=0 && b[2]>0 && b[3]>0 && b[0]+b[2]<=1.00000001 && b[1]+b[3]<=1.00000001)) throw new Error('原图框选区域超出页面。')
  return value as Box[]
}

function candidate(f: Feature, source: Source): Item {
  const text=[f.layer,f.label].filter(Boolean).join(' ')
  const type = /基础|承台|footing|foundation/i.test(text) ? 'IfcFooting'
    : /柱|column|\bCOL\b/i.test(text) ? 'IfcColumn' : /墙|wall/i.test(text) ? 'IfcWall'
    : /梁|beam/i.test(text) ? 'IfcBeam' : /板|slab/i.test(text) ? 'IfcSlab' : 'IfcBuildingElementProxy'
  const match = f.label?.match(/(?:\bH|高度?|厚度?)\s*[:=：]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|毫米|厘米|米)(?![a-z])/i)
  const value = match ? Number(match[1]) / (/^(mm|毫米)$/i.test(match[2]) ? 1000 : /^(cm|厘米)$/i.test(match[2]) ? 100 : 1) : 0
  return { ...f, id:'C'+digest([source,f]).slice(0,16),type, name:clean(f.label || f.layer || f.ref).slice(0,120) || '构件',
    z:f.z ?? 0, height:positive(value) ? value : null, status:'pending' }
}

function edited(item: Item, edit: Item): Item {
  if (!edit || item.id!==edit.id || !types.has(edit.type) || typeof edit.name!=='string' || !clean(edit.name) || edit.name.length>120 ||
    !['confirmed','pending','excluded'].includes(edit.status) || !positive(edit.length) || !positive(edit.width) ||
    !number(edit.z) || (edit.height!==null && !positive(edit.height)) || (edit.status==='confirmed' && edit.height===null))
    throw new Error('请核对构件、名称和尺寸。确认前需要有效的长度、宽度和高度或厚度。')
  const { type, name, length, width, height, z, status } = edit
  return { ...item, type, name:clean(name), length, width, height, z, status }
}

function collect(cwd: string) {
  const files: string[] = [], queue = [cwd]
  let scanned=0
  while (queue.length && scanned<20000 && files.length<limit) {
    const dir=queue.shift()!
    let entries
    try { entries=readdirSync(dir,{withFileTypes:true}) } catch { continue }
    for(const e of entries) {
      if (++scanned>20000 || files.length>=limit) break
      if(e.isSymbolicLink() || e.name.startsWith('.') || ['node_modules','Drawing Models'].includes(e.name)) continue
      const file = join(dir,e.name)
      if(e.isDirectory()) queue.push(file)
      else if(e.isFile() && allowed.test(e.name)) files.push(relative(cwd,file))
    }
  }
  return {files:files.sort(),truncated:!!queue.length || scanned>=20000 || files.length===limit}
}

async function hashFile(file: string) {
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

function schedule(source: Source, items: Item[]) {
  const rows = [['构件ID','名称','类型','核对','原图','SHA-256','原图单位','页码','比例分母','图层','原始引用','区域','原标注','原点X(m)','原点Y(m)','基底Z(m)','旋转(度)','长(m)','宽(m)','高或厚(m)','计算式','已确认毛体积(m³)']]
  for(const v of items) rows.push([v.id,v.name,v.type,v.status,source.path,source.sha256,source.unit,source.page,source.scale,v.layer,v.ref,v.roi?.join(','),v.label,
    v.x,v.y,v.z,v.angle,v.length,v.width,v.height,v.height ? [v.length,v.width,v.height].join(' × ') : '',v.status==='confirmed'?volume(v):''].map(x=>{
      const text=String(x??'')
      return typeof x==='string' && /^\s*[=+@-]/.test(text) ? "'"+text : text
    }))
  return '\uFEFF'+rows.map(r=>r.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'
}

export async function drawingModel(cwd: string, scope: string, input: any) {
  const root=realpathSync(cwd)
  if (input.action==='list') return collect(root)
  const extract=input.action==='extract'
  if (!extract && input.action!=='save' && input.action!=='export') throw new Error('不支持的建模操作。')
  const spec=extract ? input : input.source
  if (!spec || typeof spec.path!=='string' || !allowed.test(spec.path) || !within(root,resolve(root,spec.path))) throw new Error('请从当前工作区选择 DWG、DXF 或 PDF。')
  const full=realpathSync(resolve(root,spec.path))
  if(!within(root,full) || !allowed.test(full) || !statSync(full).isFile()) throw new Error('图纸不在当前工作区。')
  const file=relative(root,full), pdf=extname(file).toLowerCase()==='.pdf'
  const key=digest([scope,file,pdf ? spec.page : 0]).slice(0,24)
  const folder=modelPath(root,key)
  const prior=latest(folder)
  const sha256=await hashFile(full)
  if (!extract && sha256!==spec.sha256) throw new Error('原图内容已变化，须重新提取并核对。')
  const sameSheet=prior?.source.sha256===sha256 && (!pdf || prior?.source.scale===spec.scale)
  const manualRois=manualBoxes(pdf ? input.manualRois ?? (sameSheet ? prior?.manualRois : []) ?? [] : [])
  // Re-extract from the file on save. Never accept coordinates, layer, handle or model totals from the browser.
  const result=pdf ? await (await import('../../engineering-pdf/src/drawing-features.ts')).readPdfFeatures(root,file,spec.page,spec.scale,manualRois)
    : await (await import('../../engineering-cad/src/drawing-features.ts')).readCadFeatures(root,file,{unit:spec.unit})
  if(result.source.sha256!==sha256 || (await hashFile(full))!==sha256) throw new Error('原图在读取过程中变化，请重新打开。')
  const source: Source={...result.source,path:file}
  const warnings=[...result.warnings,'工程量为已确认矩形棱柱毛体积，未扣交叠或洞口。底标高取图元标高，缺失时按相对零点显示，请核实。']
  if (prior && (!sameSheet || prior.source.unit!==source.unit)) warnings.push('原图、单位或比例尺已变化，旧版确认未沿用。')
  const original=result.features.slice(0,limit).map(f=>candidate(f,source))
  const footprints = new Set<string>()
  for (const item of original) {
    const angle = item.angle*Math.PI/180, c = Math.cos(angle), s = Math.sin(angle)
    const center = [item.x+(item.length*c-item.width*s)/2, item.y+(item.length*s+item.width*c)/2]
    const key = [...center,item.z,item.length,item.width,((item.angle%180)+180)%180].map(round).join(',')
    if (footprints.has(key)) {
      warnings.push('存在标高、尺寸和位置重合的候选，确认前请对照图层与引用排除重复项。')
      break
    }
    footprints.add(key)
  }
  const saved=new Map(prior?.items.map(v=>[v.id,v]))
  const items=original.map(item=>saved.has(item.id)?edited(item,saved.get(item.id)!):item)
  const revision=prior?.revision ?? digest([scope,source])
  if (extract) return {source,items,manualRois,warnings,revision,preview:'preview' in result ? result.preview : undefined}
  if (revision!==input.revision) throw new Error('模型已更新，请重新加载后核对。')
  if (!Array.isArray(input.items) || input.items.length!==items.length || !items.length) throw new Error('图纸候选与当前清单不匹配。')
  const reviewed=items.map((v,i)=>edited(v,input.items[i]))
  const confirmed=reviewed.filter(i=>i.status==='confirmed')
  const components=confirmed.map((v):BimComponent=>({
    id:v.id, name:v.name, type:v.type, positionMeters:[v.x,v.y,v.z],sizeMeters:[v.length,v.width,v.height!], rotationDegrees:v.angle,
    sourceEvidence:clean([source.sha256,source.page?'P'+source.page+' 1:'+source.scale:source.unit,v.ref,v.layer,v.roi?.join(','),source.path].filter(Boolean).join(' | ')).slice(0,1024)
  }))
  if(input.action==='export' && !components.length) throw new Error('请先确认至少一个完整构件。')
  const ifc=input.action==='export' ? (await import('../../../packages/engineering-bim/rectangular-ifc.ts')).rectangularIfc(basename(file),components) : null
  const totalM3=round(confirmed.reduce((n,v)=>n+volume(v),0))
  if (latest(modelPath(root,key))?.revision!==prior?.revision) throw new Error('模型已更新，请重新加载后核对。')
  // JSON is the commit marker. Keep any files left by an interrupted export intact.
  let version=Number(prior?.version ?? 0), base: string
  do {
    base=join(folder,'model-'+String(++version).padStart(6,'0'))
  } while (existsSync(base+'.csv') || existsSync(base+'.ifc'))
  const modelPathname=base+'.json', csvPath=base+'.csv', ifcPath=base+'.ifc'
  const record={version,source,original,items:reviewed,manualRois,totalM3,warnings,confirmed:confirmed.length,previous:prior?.revision}
  const next=digest(record)
  mkdirSync(folder,{recursive:true})
  modelPath(root,key)
  writeFileSync(csvPath,schedule(source,reviewed),{flag:'wx'})
  if(ifc) writeFileSync(ifcPath,ifc,{flag:'wx'})
  writeFileSync(modelPathname,JSON.stringify({...record,revision:next}),{flag:'wx'})
  return {revision:next,totalM3,warnings,modelPath:relative(root,modelPathname),csvPath:relative(root,csvPath),ifcPath:ifc?relative(root,ifcPath):undefined}
}
