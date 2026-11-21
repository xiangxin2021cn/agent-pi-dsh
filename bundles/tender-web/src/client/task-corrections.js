export function createTaskCorrections({ React, api, cwd, onOpenDeliverable }) {
  const h = React.createElement
  return function TaskCorrections({ sessionId, receipts, zh, disabled }) {
    const [view, setView] = React.useState(null)
    const [error, setError] = React.useState('')
    const [loading, setLoading] = React.useState(false)
    const pending = React.useRef(null)
    const paragraph = React.useRef(null)
    React.useEffect(() => () => pending.current?.abort(), [])
    React.useEffect(() => {
      if (view?.location.kind !== 'paragraph' || !paragraph.current) return
      paragraph.current.focus({ preventScroll: true })
      const pane = paragraph.current.parentElement
      pane.scrollTop = paragraph.current.offsetTop - pane.clientHeight / 3
    }, [view])

    const label = loc => loc.kind === 'cell' ? loc.sheet + '!' + loc.cell
      : zh ? '第 ' + loc.paragraph + ' 段' : 'Paragraph ' + loc.paragraph
    async function open(receipt, index) {
      pending.current?.abort()
      const controller = new AbortController()
      pending.current = controller
      setError(''); setLoading(true); setView(null)
      try {
        const loc = receipt.locations[index]
        const query = new URLSearchParams({ sessionId, action: 'correction_location', receiptId: receipt.id, index: String(index) })
        if (loc.kind === 'paragraph') query.set('view','1')
        const next = await api('/api/agent-pi/professional-task?' + query, cwd(), { signal: controller.signal })
        if (controller.signal.aborted) return
        if (next.sessionId !== sessionId || next.deliverableId !== receipt.deliverableId
          || !/^[a-f0-9]{64}$/.test(next.sha256) || next.sha256 !== receipt.afterSha256
          || next.location?.kind !== loc.kind || (loc.kind === 'cell'
            ? next.location.sheet !== loc.sheet || next.location.cell !== loc.cell
            : next.location.paragraph !== loc.paragraph || !Array.isArray(next.paragraphs)
              || !next.paragraphs[loc.paragraph - 1]?.startsWith(loc.text))) {
          throw new Error(zh ? '文件版本或修改位置已变化。' : 'The file version or location has changed.')
        }
        const frame = new URLSearchParams({ sessionId, receiptId: receipt.id, index: String(index), sha256: next.sha256, cwd: next.cwd, lang: zh ? 'zh' : 'en' })
        setView({ ...next, title: receipt.title, frameUrl: '/api/agent-pi/univer-sheet?' + frame })
      } catch (err) {
        if (!controller.signal.aborted) setError(String(err.message || err))
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }

    const groups = new Map()
    for (const item of [...receipts].sort((a,b) => b.taskRevision - a.taskRevision)) {
      if (!groups.has(item.messageId)) groups.set(item.messageId, [])
      groups.get(item.messageId).push(item)
    }
    function group(items) {
      return h('div',{ key: items[0].messageId, className: 'ap-task-correction-group' },
        h('blockquote',null,items[0].request),
        ...items.map(item=>h('div',{key:item.id},
          h('strong',null,item.title || item.path),
          h('div',{className:'ap-task-correction-links'}, ...item.locations.map((loc,index)=>
            h('button',{key:index,type:'button',disabled,onClick:()=>open(item,index)},label(loc)))),
          ...(item.unlocatedChanges || []).map((reason,index)=>h('p',{key:index,className:'ap-guide-muted'},reason)))))
    }
    const [latest,...older] = groups.values()
    if (!latest) return null
    return h('section',{className:'ap-task-corrections','aria-label':zh?'修改意见与成果':'Requested changes'},
      h('h4',null,zh?'按你的意见改了哪里':'Changes made at your request'),group(latest),
      older.length>0&&h('details',null,h('summary',null,zh?'更早的修改意见':'Earlier changes'),...older.map(group)),
      loading&&h('p',{role:'status'},zh?'正在核对文件版本…':'Checking the file version…'),
      error&&h('p',{role:'alert',className:'ap-guide-error'},error),
      view&&h('section',{className:'ap-correction-preview','aria-label':zh?'修改位置预览':'Change preview'},
        h('div',{className:'ap-correction-toolbar'},
          h('strong',null,view.title,' · ',label(view.location)),
          h('span',{className:'ap-guide-muted',title:view.sha256},zh?'只读版本':'Read-only version'),
          onOpenDeliverable&&h('button',{type:'button',onClick:async()=>{
            try { await onOpenDeliverable(view.deliverableId,sessionId) }
            catch(e) { setError(String(e.message || e)) }
          }},zh?'打开完整文件':'Open full file'),
          h('button',{type:'button',onClick:()=>setView(null)},zh?'收起预览':'Close preview')),
        view.location.kind==='cell'
          ? h('iframe',{key:view.frameUrl,src:view.frameUrl,title:(zh?'只读表格：':'Read-only worksheet: ')+label(view.location),className:'ap-correction-sheet'})
          : h('div',{className:'ap-correction-document'},view.paragraphs.map((text,i)=>h('p',{
            key:i,ref:i+1===view.location.paragraph?paragraph:undefined,
            tabIndex:i+1===view.location.paragraph?-1:undefined,
            'data-paragraph':i+1,'aria-current':i+1===view.location.paragraph?'location':undefined,
          },text||'\u00a0')))))
  }
}
