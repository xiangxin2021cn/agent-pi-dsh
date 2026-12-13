import { EngineeringPdfEngine } from './engine.ts'

type Point = [number, number]
type Box = [number, number, number, number]
const round = (value: number) => Math.round(value * 1e6) / 1e6
const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])

/** Coordinates in PDF.js viewport points, including page rotation, crop and UserUnit. */
function rectangle(points: Point[], w: number, h: number, metres: number) {
  if (points.length !== 4 || !points.every(([x,y]) => Number.isFinite(x+y) && x >= 0 && y >= 0 && x <= w && y <= h)) return
  let [a,b,c,d] = points
  if (distance(a,b) < distance(b,c)) [a,b,c,d] = [b,c,d,a]
  const length = distance(a,b), width = distance(b,c)
  if (width < 0.2 || Math.abs((b[0]-a[0])*(c[0]-b[0]) + (b[1]-a[1])*(c[1]-b[1])) > length*width*0.0001) return
  if (Math.hypot(a[0]+c[0]-b[0]-d[0], a[1]+c[1]-b[1]-d[1]) > 0.01) return
  if ((b[0]-a[0])*(c[1]-b[1]) > (b[1]-a[1])*(c[0]-b[0])) [a,b] = [b,a]
  const xs = points.map(p => p[0]/w), ys = points.map(p => p[1]/h)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x:round(a[0]*metres), y:round((h-a[1])*metres), length:round(length*metres), width:round(width*metres),
    angle:round(Math.atan2(a[1]-b[1], b[0]-a[0])*180/Math.PI),
    roi:[x,y,Math.max(...xs)-x,Math.max(...ys)-y].map(round) }
}

// Conservative fallback for scans. Only isolated dark outlines with four continuous
// straight sides qualify. A connected grid, open stroke or blob is not a footprint.
function scannedFrames(pixels: Uint8ClampedArray, width: number, height: number) {
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < mask.length; i++) {
    const p = 4*i
    if (pixels[p+3] > 200 && pixels[p] + 2*pixels[p+1] + pixels[p+2] < 640) mask[i] = 1
  }
  const frames: Box[] = [], queue = new Int32Array(mask.length)
  let count = 0
  function visit(i: number) {
    if (mask[i] !== 1) return
    mask[i] = 2
    queue[count++] = i
  }
  for (let start = 0; start < mask.length && frames.length < 500; start++) {
    if (mask[start] !== 1) continue
    let left = width, right = 0, top = height, bottom = 0
    count = 0
    visit(start)
    for (let j = 0; j < count; j++) {
      const i = queue[j], x = i % width, y = Math.floor(i / width)
      left = Math.min(left,x); right = Math.max(right,x)
      top = Math.min(top,y); bottom = Math.max(bottom,y)
      if (x > 0) visit(i-1)
      if (x+1 < width) visit(i+1)
      visit(i-width); visit(i+width)
    }
    const w = right-left+1, h = bottom-top+1
    if (Math.min(w,h) < 20 || w*h > width*height*0.72 || count > w*h*0.35 || count < 2*(w+h)-4) continue
    const rows = new Uint32Array(h), cols = new Uint32Array(w)
    const edge = Math.min(8, Math.ceil(Math.min(w,h)*0.1))
    let interior = false
    for (let i = 0; i < count; i++) {
      const x = queue[i]%width-left, y = Math.floor(queue[i]/width)-top
      if (Math.min(x,y,w-x-1,h-y-1) >= edge) { interior = true; break }
      rows[y]++; cols[x]++
    }
    if (interior || !rows.subarray(0,edge).includes(w) || !rows.subarray(-edge).includes(w) ||
        !cols.subarray(0,edge).includes(h) || !cols.subarray(-edge).includes(h)) continue
    const dx = cols.filter(n => n === h).length/2, dy = rows.filter(n => n === w).length/2
    frames.push([left+dx/2, top+dy/2, w-dx, h-dy])
  }
  return frames
}

export async function readPdfFeatures(cwd: string, file: string, pageNumber: number, scale: number, rois: Box[]) {
  if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || !(Number.isFinite(scale) && scale >= 1 && scale <= 100000))
    throw new Error('请输入有效页码和该视图实际比例尺分母。')
  const engine = new EngineeringPdfEngine()
  try {
    return await engine.drawingPage(cwd, file, pageNumber, async ({ page, pdf, source, pdfjs, text, signal }) => {
      const viewport = page.getViewport({ scale: 1 })
      const w = viewport.width, h = viewport.height, metres = scale * 0.0254 / 72
      const features: any[] = [], seen = new Set<string>(), warnings = ['比例尺按当前视图计算。多比例详图、图框和表格需逐个排除。']
      function add(points: Point[], ref: string) {
        const rect = rectangle(points,w,h,metres)
        if (!rect || features.length >= 500) return
        const [x,y,rw,rh] = rect.roi
        if (rw*rh > 0.72 && !ref.includes('ROI')) return
        const key = rect.roi.join(',') + ':' + round((rect.angle+180)%180)
        if (seen.has(key)) return
        seen.add(key)
        const labels = text.items.filter((t: any) => {
          const b=t.normalizedBounds, cx=b.x+b.width/2, cy=b.y+b.height/2
          return cx>=x && cx<=x+rw && cy>=y && cy<=y+rh
        }).slice(0,3).map((t: any)=>t.text.trim()).join(' ').slice(0,120)
        features.push({ref,...rect,label:labels})
      }
      const { OPS, Util } = pdfjs, ops = await page.getOperatorList()
      const stack: number[][] = []
      let matrix = viewport.transform, unsupported = 0
      // DrawOPS in the pinned PDF.js 6 build are move, line, cubic, quadratic and close.
      for (let i=0;i<ops.fnArray.length && features.length<500;i++) {
        signal.throwIfAborted()
        const op=ops.fnArray[i], args=ops.argsArray[i]
        if (op===OPS.save || op===OPS.paintFormXObjectBegin) {
          stack.push(matrix)
          if (op===OPS.paintFormXObjectBegin && args[0]) matrix=Util.transform(matrix,args[0])
        } else if (op===OPS.restore || op===OPS.paintFormXObjectEnd) matrix=stack.pop() || viewport.transform
        else if (op===OPS.transform) matrix=Util.transform(matrix,args)
        else if (op===OPS.constructPath && args[0]!==OPS.endPath) {
          const data=args[1]?.[0]
          if (!data?.length) continue
          let points:Point[]=[], sub=0, invalid=false
          const finish=(close:boolean)=>{
            if (points.length===5 && distance(points[0],points[4])<0.01) {points.pop();close=true}
            if (!invalid && close) add(points,'P'+pageNumber+' OP '+i+'.'+sub)
            else if (points.length>1 || invalid) unsupported++
            points=[];invalid=false
          }
          for(let j=0;j<data.length;){
            const opCode=data[j++]
            if(opCode===4){finish(true);continue}
            if(opCode===2 || opCode===3){j+=opCode===2?6:4;invalid=true;continue}
            if(opCode===0){finish(false);sub++}
            else if(opCode!==1){invalid=true;break}
            const x=data[j++],y=data[j++]
            if(points.length<6) points.push([matrix[0]*x+matrix[2]*y+matrix[4],matrix[1]*x+matrix[3]*y+matrix[5]])
            else invalid=true
          }
          finish([OPS.fill, OPS.eoFill, OPS.closeStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(args[0]))
        }
      }
      const previewView=page.getViewport({scale:Math.min(2,1600/Math.max(w,h))})
      const surface=pdf.canvasFactory.create(Math.ceil(previewView.width),Math.ceil(previewView.height))
      const render=page.render({canvasContext:surface.context,viewport:previewView,background:'white'})
      const cancel=()=>render.cancel()
      signal.addEventListener('abort',cancel,{once:true})
      try {
        await render.promise
        if (!features.length && ops.fnArray.some((op: number) => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject)) {
          const { width, height } = surface.canvas
          const pixels = surface.context.getImageData(0,0,width,height).data
          const frames = scannedFrames(pixels,width,height)
          frames.forEach(([x,y,rw,rh],i) => {
            const a=x/previewView.scale, b=y/previewView.scale, c=(x+rw)/previewView.scale, d=(y+rh)/previewView.scale
            add([[a,d],[c,d],[c,b],[a,b]], 'P'+pageNumber+' SCAN '+(i+1))
          })
          if (features.length) warnings.push('扫描轮廓由像素估算，可能含表格或符号。请按图上标注修正尺寸、排除重复，再确认。')
        }
        rois.forEach(([x,y,width,height],i) => {
          const a=x*w, b=y*h, c=(x+width)*w, d=(y+height)*h
          add([[a,d],[c,d],[c,b],[a,b]], 'P'+pageNumber+' ROI '+(i+1))
        })
        if(unsupported) warnings.push('存在曲线或非闭合路径，未按外包框估算其面积。')
        if(features.length>=500) warnings.push('仅返回前 500 个矩形，请拆图复核。')
        if(!features.length) warnings.push('未识别到闭合矩形。扫描图可在原页上框选，框选尺寸需按标注核实。')
        const preview='data:image/png;base64,'+surface.canvas.toBuffer('image/png').toString('base64')
        return {source:{path:file,sha256:source.sha256,unit:'pt',page:pageNumber,scale},features,warnings,preview}
      } finally {signal.removeEventListener('abort',cancel);pdf.canvasFactory.destroy(surface)}
    })
  } finally {await engine.dispose()}
}
