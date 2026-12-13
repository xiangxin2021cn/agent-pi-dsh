export const drawingModelCss = `
.ap-dm{container-type:inline-size;min-width:0;overflow-wrap:anywhere;--dm-line:var(--dsw-alias-border-l2,#d4dbe3);--dm-muted:var(--dsw-alias-label-tertiary,#607184);--dm-tint:color-mix(in srgb,var(--ap-accent) 10%,transparent)}
.ap-dm *{box-sizing:border-box}
.ap-dm h2{font-size:15px}
.ap-dm header,.ap-dm footer,.ap-dm .dm-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.ap-dm header{margin-bottom:12px}
.ap-dm p{margin:6px 0}
.ap-dm .dm-sub,.ap-dm label{font-size:12px;color:var(--dm-muted)}
.ap-dm .dm-source{display:flex;gap:8px;flex-wrap:wrap;align-items:end}
.ap-dm .dm-source label{flex:1 1 104px;min-width:0}
.ap-dm .dm-source label:first-child{flex:5 1 240px}
.ap-dm label{display:grid;gap:4px;min-width:0}
.ap-dm input,.ap-dm select,.ap-dm .dm-source button{height:34px;min-width:0;padding:5px 8px}
.ap-dm .dm-stat{margin:14px 0 10px;align-items:baseline}
.ap-dm strong{font-size:17px;font-variant-numeric:tabular-nums}
.ap-dm .dm-work{display:grid;gap:14px;grid-template-columns:minmax(0,1fr) minmax(242px,29%)}
.ap-dm .dm-view{display:flex;flex-direction:column;gap:8px;min-width:0}
.ap-dm .dm-board{position:relative;flex:auto;min-height:268px;border-radius:8px;overflow:hidden;background:radial-gradient(#cfd8df .8px,transparent 1px) #f2f6f8 0 0/16px 16px;border:1px solid #dbe4e8}
.ap-dm .dm-board>svg{display:block;position:absolute;inset:0;width:100%;height:100%}
.ap-dm .dm-paper{overflow:auto;max-height:440px;background:#e7edf1;border:1px solid var(--dm-line);border-radius:8px}
.ap-dm .dm-paper img{display:block;width:100%;height:auto;user-select:none}
.ap-dm [data-shape]{cursor:pointer}
.ap-dm [data-shape]:hover{stroke:#0a354a;stroke-width:2.2}
.ap-dm .dm-edit{display:grid;gap:8px;align-content:start;min-width:0}
.ap-dm .dm-fields{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr))}
.ap-dm .dm-info{line-height:1.55;border-bottom:1px solid var(--dm-line);padding-bottom:8px}
.ap-dm .dm-info p{margin:0 0 4px}
.ap-dm .dm-table{max-height:234px;overflow:auto;margin-top:14px;border-block:1px solid var(--dm-line)}
.ap-dm table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
.ap-dm th,.ap-dm td{padding:7px 10px;text-align:left}
.ap-dm th{position:sticky;top:0;z-index:1;background:var(--dsw-alias-bg-base,#fff);color:var(--dm-muted);font-weight:500}
.ap-dm tbody tr{cursor:pointer;border-top:1px solid var(--dm-line)}
.ap-dm tbody tr[aria-selected=true],.ap-dm tbody tr:hover{background:var(--dm-tint)}
.ap-dm tbody tr[aria-selected=true]{box-shadow:inset 3px 0 var(--ap-accent)}
.ap-dm [data-state=confirmed]{color:var(--ap-success,#077d70)}
.ap-dm [data-state=excluded]{color:var(--dm-muted)}
.ap-dm .dm-name{display:block;padding:0;font:inherit;color:inherit;border:0;background:none;cursor:pointer;max-width:24em;text-overflow:ellipsis;overflow:hidden}
.ap-dm [aria-pressed=true]{background:var(--dm-tint);border-color:var(--ap-accent);color:var(--ap-accent)}
.ap-dm footer{margin-top:12px}
.ap-dm details{margin-top:10px;color:var(--dm-muted);font-size:12px}
.ap-dm summary{cursor:pointer}
.ap-dm details ul{overflow:auto;max-height:150px}
.ap-dm [role=alert]{color:var(--ap-destructive,#b74434)}
@container(max-width:630px){.ap-dm .dm-work{grid-template-columns:minmax(0,1fr)}.ap-dm .dm-source label:first-child{flex-basis:100%}.ap-dm .dm-name{max-width:12em}.ap-dm .dm-board{min-height:246px}}
`

const types = { IfcWall: '墙', IfcColumn: '柱', IfcSlab: '板', IfcBeam: '梁', IfcFooting: '基础', IfcMember: '杆件', IfcBuildingElementProxy: '未分类构件' }
const inRange = value => Number.isFinite(value) && Math.abs(value) <= 100000
const positive = value => inRange(value) && value > 0
export function grossVolume(item) {
  return [item.length, item.width, item.height].every(positive) ? Number((item.length * item.width * item.height).toFixed(9)) : null
}

// The origin is the source rectangle's first corner. Rotate the two local axes,
// then project its four corners at the base and, when known, the top elevation.
export function drawingFaces(items, view) {
  const plan = view === 'plan', faces = []
  const project = (x, y, z) => plan ? [x, -y, z] : [(x + y) * Math.sqrt(3) / 2, (x - y) / 2 - z, x - y + z]
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const row of items) {
    if (!positive(row.length) || !positive(row.width) || !Number.isFinite(row.z)) continue
    const angle = row.angle * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle)
    const footprint = [[0, 0], [row.length, 0], [row.length, row.width], [0, row.width]]
      .map(([u, v]) => [row.x + u * c - v * s, row.y + u * s + v * c])
    const plane = z => footprint.map(([x, y]) => project(x, y, z))
    const solid = positive(row.height)
    const top = plane(row.z + (solid ? row.height : 0))
    const face = (points, shade) => {
      for (const [x, y] of points) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x)
        minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      }
      faces.push({ row, points, shade, depth: points.reduce((sum, p) => sum + p[2], 0) / 4 })
    }
    face(top, 0)
    if (!plan && solid) {
      const base = plane(row.z)
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        if (base[j][0] > base[i][0]) face([base[i], base[j], top[j], top[i]], base[j][1] > base[i][1] ? 1 : 2)
      }
    }
  }
  if (!faces.length) return { faces, viewBox: '0 0 1 1' }
  const w = maxX - minX, h = maxY - minY, pad = Math.max(w, h) * 0.08
  return { faces: faces.sort((a, b) => a.depth - b.depth), viewBox: [minX - pad, minY - pad, w + pad * 2, h + pad * 2].join(' ') }
}

const colors = {
  pending: ['#acbfd0', '#7794aa', '#56768f'],
  confirmed: ['#61c4ba', '#238f8d', '#176c72'],
  excluded: ['#d5dadd', '#c2c9cd', '#adb7bb'],
  selected: ['#ffd17a', '#ec9a41', '#d07225'],
}

export function createDrawingModel({ React, api, onOpenFile }) {
  const h = React.createElement
  return function DrawingModel({ cwd, projectId, sessionId, locale }) {
    const zh = !String(locale).startsWith('en'), t = (cn, en) => zh ? cn : en
    const [list, setList] = React.useState({ files: [] })
    const [path, setPath] = React.useState('')
    const [page, setPage] = React.useState('1'), [scale, setScale] = React.useState(''), [unit, setUnit] = React.useState('')
    const [model, setModel] = React.useState(null), [receipt, setReceipt] = React.useState(null)
    const [selected, setSelected] = React.useState(''), [view, setView] = React.useState('iso'), [focus, setFocus] = React.useState(false)
    const [dirty, setDirty] = React.useState(false), [busy, setBusy] = React.useState(''), [error, setError] = React.useState('')
    const table = React.useRef(null), paper = React.useRef(null)
    const available = cwd && (projectId || sessionId)
    const endpoint = '/api/agent-pi/engineering/drawing-model?' + (projectId ? 'projectId=' + encodeURIComponent(projectId) : 'sessionId=' + encodeURIComponent(sessionId))
    const pdf = /\.pdf$/i.test(path)
    const items = model?.items || [], source = model?.source
    const current = items.find(row => row.id === selected)
    const canConfirm = row => row.name.trim() && grossVolume(row) != null && inRange(row.z)
    const invalid = items.some(row => !row.name.trim() || !positive(row.length) || !positive(row.width) || !inRange(row.z)
      || (row.height != null && !positive(row.height)) || (row.status === 'confirmed' && !canConfirm(row)))
    const confirmed = items.filter(row => row.status === 'confirmed' && canConfirm(row))
    const sum = confirmed.reduce((total, row) => total + grossVolume(row), 0)
    const n = value => value == null ? '—' : String(Number(value.toFixed(9)))
    const status = { pending: t('待核实', 'Pending'), confirmed: t('已确认', 'Confirmed'), excluded: t('已排除', 'Excluded') }
    const typeName = type => zh ? types[type] : type.replace(/^Ifc/, '')
    const location = current && [source.page && t('第 ' + source.page + ' 页', 'Page ' + source.page), current.layer && t('图层 ', 'Layer ') + current.layer,
      (pdf ? '' : t('句柄/引用 ', 'Handle/ref ')) + current.ref, current.label && t('标注 ', 'Label ') + current.label,
      'X ' + n(current.x) + ' · Y ' + n(current.y) + ' m · ' + n(current.angle) + '°'].filter(Boolean).join(' · ')
    const warnings = [...new Set([...(model?.warnings || []), ...(receipt?.warnings || [])])]
    const scene = React.useMemo(() => drawingFaces(focus && current ? [current] : items, view), [model, view, focus, focus && current])
    const button = (text, click, props = {}) => h('button', { type: 'button', className: 'ap-btn', onClick: click, ...props }, text)
    const open = (file, locator, page) => onOpenFile({ cwd, path: file, locator, page, sessionId })
    const request = async (action, signal) => {
      if (!available || busy) return
      if (action === 'extract' && dirty && !window.confirm(t('重新读取会放弃未保存的修改，继续吗？', 'Discard unsaved edits and read again?'))) return
      setBusy(action); setError('')
      const post = input => api(endpoint, cwd, { method: 'POST', signal, body: JSON.stringify(input) })
      const payload = { source, items, revision: model?.revision, manualRois: model?.manualRois || [] }
      const manual = action === 'manual'
      try {
        if (manual && dirty) {
          const saved = await post({ action: 'save', ...payload })
          payload.revision = saved.revision
          setModel({ ...model, revision: saved.revision }); setReceipt(saved); setDirty(false)
        }
        const result = await post(action === 'list' ? { action } : action === 'extract' || manual
          ? { action: 'extract', path, ...(pdf ? { page: Number(page), scale: Number(scale) } : unit ? { unit } : {}),
              ...(manual ? { manualRois: [...payload.manualRois, rect] } : {}) }
          : { action, ...payload })
        if (signal?.aborted) return
        if (action === 'list') {
          setList(result)
          if (!path && result.files.length) setPath(result.files[0])
        } else if (action === 'extract' || manual) {
          if (manual && (result.source.sha256 !== source.sha256 || result.revision !== payload.revision)) {
            setError(t('原图或核量记录已变化，请重新读取再框选。', 'The drawing or saved quantities changed. Read it again before selecting.'))
            return
          }
          const previous = new Set(items.map(row => row.id))
          const added = manual && result.items.find(row => !previous.has(row.id))
          if (manual && !added) {
            setError(t('未添加构件，请核对框选范围是否过小或重复。', 'No new element. Check for a very small or duplicate selection.'))
            return
          }
          setModel(result); setSelected(added?.id || result.items[0]?.id || '')
          setDirty(manual && !!added); setReceipt(null); setFocus(false); setDrawing(false); setRect(null)
          setView(result.preview && (manual || !result.items.length) ? 'paper' : 'iso')
        } else {
          setReceipt(result); setModel({ ...model, revision: result.revision }); setDirty(false)
        }
      } catch (e) { if (!signal?.aborted) setError(e.message) }
      finally { if (!signal?.aborted) setBusy('') }
    }
    React.useEffect(() => {
      const controller = new AbortController()
      void request('list', controller.signal)
      return () => controller.abort()
    }, [cwd, endpoint])
    React.useEffect(() => {
      const panel = table.current, row = panel?.querySelector('tr[aria-selected=true]')
      if (!row) return
      const outer = panel.getBoundingClientRect(), inner = row.getBoundingClientRect()
      if (inner.top < outer.top + 32 || inner.bottom > outer.bottom) panel.scrollTop += inner.top - outer.top - outer.height / 2
    }, [selected])
    const locate = () => {
      const panel = paper.current, roi = current?.roi
      if (!panel || !roi) return
      const top = roi[1] * panel.scrollHeight, height = roi[3] * panel.scrollHeight
      if (top < panel.scrollTop || top + height > panel.scrollTop + panel.clientHeight) {
        panel.scrollTop = top + (height - panel.clientHeight) / 2
      }
    }
    React.useEffect(locate, [selected, view])
    const edit = patch => {
      if (busy) return
      const next = { ...current, ...(current.status === 'confirmed' ? { status: 'pending' } : {}), ...patch }
      setModel({ ...model, items: items.map(row => row.id === current.id ? next : row) })
      setDirty(true); setReceipt(null); setError('')
    }
    const field = (label, key) => h('label', { key }, label, h('input', {
      type: 'number', step: 'any', min: key === 'z' ? -100000 : 0, max: 100000,
      value: current[key] == null ? '' : Number(current[key].toPrecision(12)), disabled: !!busy,
      placeholder: t('待核实', 'Unknown'), onChange: e => edit({ [key]: e.target.value === '' ? null : Number(e.target.value) }),
    }))
    const canRead = path && (!pdf || (Number.isSafeInteger(Number(page)) && Number(page) > 0 && Number(scale) >= 1 && inRange(Number(scale))))
    const preview = model?.preview?.startsWith('data:image/png') && model.preview
    const viewButton = (key, title) => button(title, () => setView(key), { 'aria-pressed': view === key })
    const selectShape = row => ({ onClick: () => setSelected(row.id), 'data-shape': row.id, 'vectorEffect': 'non-scaling-stroke',
      stroke: selected === row.id ? '#9b520d' : '#466277', strokeWidth: selected === row.id ? 1.9 : 0.9,
      strokeDasharray: row.status === 'excluded' ? '4 3' : undefined })
    const [drawing, setDrawing] = React.useState(false), [rect, setRect] = React.useState(null)
    const origin = React.useRef(null)
    const point = e => {
      const r = e.currentTarget.getBoundingClientRect()
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map(v => Math.min(1, Math.max(0, v)))
    }
    const move = e => {
      if (!origin.current) return
      const [x, y] = point(e), [a, b] = origin.current
      setRect([Math.min(x, a), Math.min(y, b), Math.abs(x - a), Math.abs(y - b)])
    }
    const previewPanel = preview && view === 'paper' && h('div', { className: 'dm-paper', ref: paper },
      h('div', { style: { position: 'relative' } },
        h('img', { src: preview, alt: t('原图第 ' + source.page + ' 页', 'Original page ' + source.page), draggable: false, onLoad: locate }),
        h('svg', { viewBox: '0 0 1 1', preserveAspectRatio: 'none', 'aria-label': t('原页定位与框选', 'Page location and selection'),
          style: { position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: drawing ? 'none' : 'auto', cursor: drawing ? 'crosshair' : 'default' },
          onPointerDown: e => {
            if (!drawing || busy || !e.isPrimary || e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId); origin.current = point(e); setRect(null)
          },
          onPointerMove: move, onPointerUp: e => { move(e); origin.current = null },
          onPointerCancel: () => { origin.current = null; setRect(null) },
        },
        items.filter(row => row.roi).map(row => h('rect', { key: row.id, ...selectShape(row), x: row.roi[0], y: row.roi[1], width: row.roi[2], height: row.roi[3],
          pointerEvents: drawing ? 'none' : 'auto', fill: row.id === selected ? '#fa9e2b' : '#51879a', fillOpacity: row.id === selected ? 0.4 : 0.08 })),
        rect && h('rect', { x: rect[0], y: rect[1], width: rect[2], height: rect[3], fill: '#0fbba4', fillOpacity: 0.3, stroke: '#087f78', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }))))
    const choose = setter => event => {
      if (dirty && !window.confirm(t('切换图纸或比例会放弃未保存的修改，继续吗？', 'Discard unsaved edits to change the source or scale?'))) return
      setter(event.target.value); setModel(null); setDirty(false); setReceipt(null); setError(''); setRect(null); setDrawing(false)
    }
    return h('section', { className: 'ap-sec ap-dm', 'aria-label': t('图纸建模与核量', 'Drawing model and quantities') },
      h('header', null, h('h2', null, t('图纸建模与核量', 'Drawing model and quantities')),
        available && button(t('刷新图纸', 'Refresh drawings'), () => request('list'), { className: 'ap-btn link', disabled: !!busy })),
      !available ? h('p', null, t('请新建工程项目或打开工作区会话。', 'Create an engineering project or open a workspace session.')) :
        h('div', { className: 'dm-source' },
          h('label', null, t('工作区图纸', 'Workspace drawing'),
            h('select', { value: path, onChange: choose(setPath), title: path, disabled: !!busy },
              h('option', { value: '' }, t('选择 DWG、DXF 或 PDF', 'Choose DWG, DXF or PDF')),
              list.files.map(file => h('option', { key: file, value: file }, file.startsWith(cwd) ? file.slice(cwd.length).replace(/^[\\/]/, '') : file)))),
          pdf ? h(React.Fragment, null,
            h('label', null, t('页码', 'Page'), h('input', { type: 'number', min: 1, value: page, disabled: !!busy, onChange: choose(setPage) })),
            h('label', null, t('比例尺 1 ∶', 'Scale 1 ∶'), h('input', { type: 'number', min: 1, max: 100000, step: 'any', value: scale, placeholder: t('如 100', 'e.g. 100'), disabled: !!busy, onChange: choose(setScale) }))) :
            h('label', null, t('图纸单位', 'Drawing unit'), h('select', { value: unit, onChange: choose(setUnit), disabled: !!busy },
              h('option', { value: '' }, t('按图纸识别', 'From drawing')), ['mm', 'cm', 'm', 'ft', 'in'].map(key => h('option', { key, value: key }, key)))),
          button(busy === 'extract' ? t('正在读取…', 'Reading…') : t('生成候选构件', 'Generate candidates'), () => request('extract'), { className: 'ap-btn primary', disabled: !!busy || !canRead })),
      available && !model && h('p', { className: 'dm-sub' }, busy === 'list' ? t('正在读取工作区…', 'Reading workspace…') :
        list.files.length ? (pdf ? t('请核实本页实际比例。扫描件可在原图上框选构件。', 'Verify this page’s scale. Select rectangles on scanned pages manually.') :
          t('读取选中的图纸及已保存的核量记录。请核实图纸单位。', 'Read the chosen drawing and saved edits. Check the drawing unit.')) :
          t('请先把 DWG、DXF 或 PDF 添加到工作区，再刷新图纸。', 'Add a DWG, DXF or PDF to the workspace and refresh the list.')),
      list.truncated && h('p', { className: 'dm-sub' }, t('图纸列表过长，仅显示部分文件。', 'Only part of the drawing list is shown.')),
      model && h(React.Fragment, null,
        h('div', { className: 'dm-row dm-stat' },
          h('span', null, t('已确认 ', 'Confirmed ') + confirmed.length + ' / ' + items.length + t(' 件 · 毛体积 ', ' · Gross volume '), h('strong', null, n(sum) + ' m³')),
          h('span', { className: 'dm-sub' }, t('待核实 ', 'Pending ') + items.filter(row => row.status === 'pending').length + t(' · 已排除 ', ' · Excluded ') + items.filter(row => row.status === 'excluded').length)),
        !items.length && h('p', null, preview ? t('未检出矩形，可在原页框选。', 'No rectangles detected. Select one on the page.') : t('未检出可用构件，请核查图纸范围与单位。', 'No candidates detected. Check scope and units.')),
        (items.length > 0 || preview) && h('div', { className: 'dm-work' },
          h('div', { className: 'dm-view' },
            h('div', { className: 'dm-row' },
              h('div', { className: 'ap-actions' }, viewButton('iso', t('轴测', 'Isometric')), viewButton('plan', t('俯视', 'Plan')), preview && viewButton('paper', t('原图', 'Original'))),
              view === 'paper' ? button(drawing ? t('取消框选', 'Cancel selection') : t('框选构件', 'Draw rectangle'), () => { setDrawing(!drawing); setRect(null) }, { 'aria-pressed': drawing, disabled: !!busy }) :
                current && button(focus ? t('显示全部', 'Show all') : t('聚焦所选', 'Focus selected'), () => setFocus(!focus), { 'aria-pressed': focus })),
            previewPanel || h('div', { className: 'dm-board' },
              h('svg', { viewBox: scene.viewBox, 'aria-label': t('构件几何预览', 'Component geometry') }, scene.faces.map(({ row, points, shade }, index) =>
                h('polygon', { key: index, ...selectShape(row), points: points.map(([x,y]) => x + ',' + y).join(' '),
                  fill: colors[row.id === selected ? 'selected' : row.status][shade], fillOpacity: row.status === 'excluded' ? 0.35 : 1 },
                  h('title', null, row.name + ' · ' + status[row.status]))))),
            view === 'paper' && drawing && h('div', { className: 'dm-row' },
              h('span', { className: 'dm-sub' }, t('拖动框选一个矩形。', 'Drag a rectangle over an element.')),
              button(dirty ? t('保存并添加框选', 'Save and add rectangle') : t('添加框选构件', 'Add selected rectangle'), () => request('manual'),
                { className: 'ap-btn primary', disabled: !!busy || invalid || !rect || !rect[2] || !rect[3] })),
            h('span', { className: 'dm-sub' }, t('按矩形棱柱计算毛体积，未扣洞口和交叠。缺少高度时仅显示轮廓。', 'Gross rectangular prisms. Openings and overlaps are not deducted. Unknown heights show only footprints.'))),
          h('div', { className: 'dm-edit' },
            h('div', { className: 'dm-info' },
              h('p', { className: 'dm-sub', title: source.sha256 }, source.path + ' · ' + (source.scale ? '1 ∶ ' + source.scale : source.unit)),
              current && h('p', { className: 'dm-sub' }, location),
              button(t('查看原图', 'Open original'), () => open(source.path, location, source.page), { className: 'ap-btn link' })),
            current && h(React.Fragment, null,
              h('div', { className: 'dm-fields' },
                h('label', null, t('构件名称', 'Name'), h('input', { value: current.name, maxLength: 120, disabled: !!busy, onChange: e => edit({ name: e.target.value }) })),
                h('label', null, t('构件类型', 'Type'), h('select', { value: current.type, disabled: !!busy, onChange: e => edit({ type: e.target.value }) },
                  Object.keys(types).map(type => h('option', { key: type, value: type }, typeName(type))))),
                field(t('长度 / m', 'Length / m'), 'length'), field(t('宽度 / m', 'Width / m'), 'width'),
                field(t('高度或厚度 / m', 'Height or depth / m'), 'height'), field(t('底标高 / m', 'Base elevation / m'), 'z')),
              h('div', { className: 'dm-row' }, h('span', { 'data-state': current.status }, status[current.status]),
                h('span', null, n(current.length) + ' × ' + n(current.width) + ' × ' + n(current.height) + ' = ' + n(grossVolume(current)) + ' m³')),
              h('div', { className: 'ap-actions' },
                button(t('确认构件', 'Confirm'), () => edit({ status: 'confirmed' }), { className: 'ap-btn primary', disabled: !!busy || !canConfirm(current) || current.status === 'confirmed' }),
                button(current.status === 'excluded' ? t('恢复待核实', 'Restore') : t('排除', 'Exclude'), () => edit({ status: current.status === 'excluded' ? 'pending' : 'excluded' }), { disabled: !!busy })),
              h('span', { className: 'dm-sub' }, t('底标高默认相对零点。修改后须重新确认。', 'Base elevation defaults to a relative zero. Confirm again after editing.'))))),
        items.length > 0 && h('div', { className: 'dm-table', ref: table },
          h('table', { 'aria-label': t('候选构件清单', 'Candidate elements') },
            h('thead', null, h('tr', null, [t('构件', 'Element'), t('类型', 'Type'), t('长 × 宽 × 高 / m', 'L × W × H / m'), t('毛体积 / m³', 'Gross m³'), t('状态', 'Status')].map(text => h('th', { key: text, scope: 'col' }, text)))),
            h('tbody', null, items.map(row => h('tr', { key: row.id, 'aria-selected': row.id === selected, onClick: () => setSelected(row.id) },
              h('td', null, button(row.name || row.ref, () => setSelected(row.id), { className: 'dm-name', title: row.name + ' · ' + row.ref })),
              h('td', null, typeName(row.type)), h('td', null, [row.length, row.width, row.height].map(n).join(' × ')),
              h('td', null, row.status === 'excluded' ? '—' : n(grossVolume(row))), h('td', { 'data-state': row.status }, status[row.status])))))),
        warnings.length > 0 && h('details', { open: true }, h('summary', null, t('图纸核对提示', 'Drawing checks') + ' · ' + warnings.length),
          h('ul', null, warnings.map((text, i) => h('li', { key: i }, text)))),
        invalid && h('p', { role: 'alert' }, t('请核对名称、正数尺寸和底标高。未知高度可留空待核实。', 'Check name, positive dimensions and base elevation. Leave unknown heights blank for review.')),
        h('footer', null,
          h('span', { className: 'dm-sub', role: 'status' }, busy && busy !== 'list' ? t('处理中…', 'Working…') : dirty ? t('修改尚未保存', 'Unsaved changes') : receipt ? t('已保存 · ', 'Saved · ') + n(receipt.totalM3) + ' m³' : ''),
          h('div', { className: 'ap-actions' },
            button(t('保存核量', 'Save quantities'), () => request('save'), { disabled: !!busy || invalid || !items.length }),
            button(t('导出 IFC', 'Export IFC'), () => request('export'), { className: 'ap-btn primary', disabled: !!busy || invalid || !confirmed.length }))),
        receipt && h('div', { className: 'ap-actions' }, [receipt.ifcPath, receipt.csvPath, receipt.modelPath].filter(Boolean).map(file =>
          button(file.split(/[\\/]/).pop(), () => open(file), { key: file, className: 'ap-btn link', title: file })))),
      error && h('p', { role: 'alert' }, error))
  }
}
