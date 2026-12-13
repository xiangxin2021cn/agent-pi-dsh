import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drawingModel } from '../src/drawing-model.ts'

const require = createRequire(new URL('../../tender-host/package.json',import.meta.url))
const { PDFDocument } = require('pdf-lib')
const isolated = (t: any) => {
  const root=mkdtempSync(join(tmpdir(),'agent-pi-model-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return (name: string)=>join(root,name)
}

test('CAD evidence to review to IFC and quantity revisions, with stale draft and changed source rejection',async t=>{
  const path=isolated(t)
  const dxf=[0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1027',9,'$INSUNITS',70,4,0,'ENDSEC',
    0,'SECTION',2,'ENTITIES',0,'LWPOLYLINE',5,'3B',8,'WALL',90,4,70,1,10,0,20,0,10,4000,20,0,10,4000,20,200,10,0,20,200,0,'ENDSEC',0,'EOF',''].join('\n')
  writeFileSync(path('Q.dxf'),dxf)
  const call=(input:unknown)=>drawingModel(path(''),'engineering:test',input) as Promise<any>
  assert.deepEqual((await call({action:'list'})).files,['Q.dxf'])
  const args={action:'extract',path:'Q.dxf'}
  const d=await call(args)
  assert.equal(d.items.length,1)
  const item=d.items[0]
  assert.equal(item.status,'pending')
  assert.equal(item.type,'IfcWall')
  assert.equal(item.height,null)
  assert.equal(item.length,4)
  assert.equal(item.width,0.2)
  await assert.rejects(call({...d,action:'export'}),/确认/)
  item.status='confirmed'
  await assert.rejects(call({...d,action:'save'}),/尺寸/)
  item.height=3
  item.ref='forged'
  const saved=await call({...d,action:'save'})
  assert.equal(saved.totalM3,2.4)
  assert.doesNotMatch(readFileSync(path(saved.modelPath),'utf8'),/forged/)
  await assert.rejects(call({...d,action:'save'}),/更新/)
  const loaded=await call(args)
  assert.equal(loaded.items[0].height,3)
  loaded.items[0].height=3.5
  const partial=path(saved.csvPath.replace('000001','000002'))
  writeFileSync(partial, 'interrupted export')
  const receipt=await call({...loaded,action:'export'})
  assert.equal(receipt.totalM3,2.8)
  assert.equal(readFileSync(partial,'utf8'),'interrupted export')
  assert.match(receipt.modelPath,/000003/)
  assert.match(readFileSync(path(receipt.ifcPath),'utf8'),/IFCWALL\(/)
  assert.match(readFileSync(path(receipt.csvPath),'utf8'),/2\.8/)
  assert.equal(JSON.parse(readFileSync(path(saved.modelPath),'utf8')).totalM3,2.4)
  writeFileSync(path('Q.dxf'),dxf.replaceAll('4000','5000'))
  await assert.rejects(call({...loaded,action:'export'}),/原图/)
  assert.equal((await call(args)).items[0].status,'pending')
  const entities=dxf.slice(dxf.indexOf('0\nLWPOLYLINE'),dxf.lastIndexOf('0\nENDSEC'))
  writeFileSync(path('Q.dxf'),dxf.replace(entities,entities+entities.replace('3B','3C')))
  const twins=await call(args)
  assert.equal(twins.items.length,2)
  assert.match(twins.warnings.join(' '), /重合/)
  await assert.rejects(call({action:'extract',path:'../outside.dwg'}),/工作区/)
})

test('vector PDF applies page scale and source location, and a blank page accepts manual ROI',async t=>{
  const path=isolated(t), pdf=await PDFDocument.create()
  const page=pdf.addPage([720,360])
  page.drawRectangle({x:72,y:72,width:144,height:72})
  page.drawText('SLAB H=200mm',{x:80,y:103,size:10})
  page.drawCircle({x:510,y:100,size:44})
  pdf.addPage([720,360])
  writeFileSync(path('sample.pdf'),await pdf.save())
  const call=(q:unknown)=>drawingModel(path(''),'session:pdf',q) as Promise<any>
  const args={action:'extract',path:'sample.pdf',page:1}
  await assert.rejects(call(args),/比例尺/)
  const draft=await call({...args,scale:100})
  assert.equal(draft.items.length,1)
  const item=draft.items[0]
  assert.equal(item.type,'IfcSlab')
  assert.deepEqual([item.length,item.width,item.height],[5.08,2.54,.2])
  assert.equal(item.status,'pending')
  assert.deepEqual(item.roi,[.1,.6,.2,.2])
  assert.match(draft.preview,/^data:image\/png;base64,/)
  assert.equal((await call({...draft,action:'save'})).totalM3,0)
  const other=await call({...args,scale:50})
  assert.equal(other.items[0].length,2.54)
  assert.match(other.warnings.join(),/旧版确认/)
  const scan={...args,page:2,scale:100}
  assert.equal((await call(scan)).items.length,0)
  await assert.rejects(call({...scan,manualRois:[[0,0,1,2]]}),/区域/)
  const roi=await call({...scan,manualRois:[[.1,.6,.2,.2]]})
  assert.equal(roi.items[0].length,5.08)
  roi.items[0].height=.3
  roi.items[0].status='confirmed'
  const result=await call({...roi,action:'export'})
  assert.equal(result.totalM3,3.87096)
  assert.equal((await call(scan)).items[0].status,'confirmed')
})

test('scanned page proposes a closed outline, ignores an open frame and a grid, and preserves manual review',async t=>{
  const path=isolated(t), pdf=await PDFDocument.create()
  const {createCanvas}=require('@napi-rs/canvas')
  const scan=createCanvas(800,480), ctx=scan.getContext('2d')
  ctx.fillStyle='white'
  ctx.fillRect(0,0,800,480)
  ctx.strokeStyle='#183250'
  ctx.lineWidth=2
  ctx.strokeRect(10,10,780,460)
  ctx.strokeRect(50,80,100,200)
  ctx.strokeRect(240,90,170,200)
  ctx.strokeRect(520,90,120,200)
  ctx.fillRect(237,140,8,45)
  ctx.beginPath();ctx.moveTo(520,180);ctx.lineTo(640,180);ctx.stroke()
  const img=await pdf.embedPng(scan.toBuffer('image/png'))
  pdf.addPage([400,240]).drawImage(img,{x:0,y:0,width:400,height:240})
  writeFileSync(path('scan.pdf'),await pdf.save())
  const call=(q:unknown)=>drawingModel(path(''),'session:scan',q) as Promise<any>
  const args={action:'extract',path:'scan.pdf',page:1,scale:100}
  const draft=await call(args)
  assert.equal(draft.items.length,1)
  assert.equal(draft.items[0].ref,'P1 SCAN 1')
  assert.equal(draft.items[0].height,null)
  assert.equal(draft.items[0].status,'pending')
  assert.ok(Math.abs(draft.items[0].length-100*100*.0254/72)<.01)
  assert.match(draft.warnings.join(' '),/像素/)
  const extra=await call({...args,manualRois:[[.30,.18,.21,.42]]})
  assert.equal(extra.items.length,2)
  assert.equal((await call({...extra,action:'save'})).totalM3,0)
  assert.equal((await call(args)).items.length,2)
})
