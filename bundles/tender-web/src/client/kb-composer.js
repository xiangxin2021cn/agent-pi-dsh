import { mainSessionId } from './kb-session-bridge.js'

// Native Enter and Send call SessionInput.submit directly, bypassing inputActions.
// Keep the editor's references, quotes, attachments and delivery mode intact.
function guardKbSubmission(input, sessionId, kb, tAp) {
  const submit = input.submit
  let waiting = false
  const guarded = (...args) => {
    if (waiting) return
    if (!kb.hasKbTaskSelectionSave(sessionId)) return submit.apply(input, args)
    const before = input.state.getSnapshot()
    const selection = kb.kbTaskOf(sessionId)
    waiting = true
    kb.flushKbTaskSelection(sessionId).then(() => {
      if (input.submit !== guarded) return
      const current = input.state.getSnapshot()
      const saved = kb.kbTaskOf(sessionId)
      if (current.draftRev !== before.draftRev || current.phase !== before.phase
        || JSON.stringify(current.attachmentIds) !== JSON.stringify(before.attachmentIds)
        || JSON.stringify(saved.slugs) !== JSON.stringify(selection.slugs)
        || JSON.stringify(saved.templateBindings) !== JSON.stringify(selection.templateBindings)) return
      submit.apply(input, args)
    }, () => {
      if (input.submit === guarded) input.notify('error', tAp('kb.menuFailed'))
    }).finally(() => { waiting = false })
  }
  input.submit = guarded
  return () => { if (input.submit === guarded) input.submit = submit }
}

// DSH 0.3.0-alpha.1 puts every plugin command after built-ins. Reorder the
// source rows (also used by keyboard selection) only in the unfiltered menu.
// If the host no longer exposes this registry the command still works normally.
export function positionKbCommand(inputTriggers) {
  const source = inputTriggers?.live?.sources?.find?.(row => row.trigger === '/' && row.name === 'command')
  if (!source || typeof source.candidates !== 'function' || Object.isFrozen(source)) return
  const original = source.candidates
  const ordered = async (session, request) => {
    const rows = await original.call(source, session, request)
    if (request.query !== '') return rows
    const file = rows.find(row => row.name === 'file')
    const kb = rows.find(row => row.name === 'knowledge-base')
    if (!file || !kb || !file.section) return rows
    const result = rows.filter(row => row !== kb)
    result.splice(result.indexOf(file) + 1, 0, { ...kb, section: file.section })
    return result
  }
  source.candidates = ordered
  return () => { if (source.candidates === ordered) source.candidates = original }
}

export function installKbComposer(ctx, kb, { React, Icon, productCapabilities, tAp, useApLang, kbTitle, kbCategoryLabel, sortKbCategories, groupKbEntries }) {
  const h = React.createElement
  ctx.inject(['commandUi', 'sessions', 'conversation', 'slots'], (scope) => {
    const { sessions, conversation } = scope
    scope.effect?.(() => positionKbCommand(scope.get?.('inputTriggers')))
    let launcher
    scope.commandUi.register({
      name: 'knowledge-base',
      label: () => tAp('nav.kb'),
      description: () => {
        const count = launcher && kb.kbTaskOf(launcher.sessionId).slugs.length
        return count ? tAp('kb.menuCount', { n: count }) : tAp('kb.menuScope')
      },
      icon: ({ size }) => Icon('book', size),
      available: ({ sessionId }) => productCapabilities.current().knowledge && launcher?.sessionId === sessionId,
      ui: { kind: 'action', run: ({ sessionId }) => { if (launcher?.sessionId === sessionId) launcher.open() } },
    })

    function MainOverlay(props) {
      const enabled = productCapabilities.use().knowledge
      const main = props.useSessions(mainSessionId)
      const cwd = props.useSessions(snapshot => snapshot.byId[props.sessionId]?.cwd || '')
      return enabled && main && main === props.sessionId ? h(Overlay, { key: main, sessionId: main, cwd }) : null
    }

    function Overlay({ sessionId, cwd }) {
      const [open, setOpen] = React.useState(false)
      const task = kb.useKbTask(sessionId)
      useApLang()
      React.useEffect(() => {
        const owner = sessions.scope(sessionId)
        if (!owner) return
        const input = conversation.input.for(owner)
        const current = { sessionId, open: () => setOpen(true), focus: () => input.focus() }
        launcher = current
        const dispose = guardKbSubmission(input, sessionId, kb, tAp)
        return () => {
          if (launcher === current) launcher = undefined
          dispose()
        }
      }, [sessionId])
      if (!open) return task.status === 'failed'
        ? h('button', { type: 'button', className: 'ap-kb-retry', onClick: () => setOpen(true) }, tAp('kb.menuFailed'))
        : null
      return h(Menu, { sessionId, cwd, task, dismiss: (focus) => {
        setOpen(false)
        if (focus && launcher?.sessionId === sessionId) launcher.focus()
      } })
    }

    function Menu({ sessionId, cwd, task, dismiss }) {
      const panel = React.useRef(null)
      const [query, setQuery] = React.useState('')
      const [data, setData] = React.useState(null)
      const [error, setError] = React.useState('')
      const [revision, refresh] = React.useReducer(value => value + 1, 0)
      React.useEffect(() => {
        let active = true
        setError('')
        kb.loadKbTask(sessionId, cwd, () => active).then(body => {
          if (active) setData(body)
        }, err => { if (active) setError(err.message) })
        window.addEventListener('agent-pi-kb-changed', refresh)
        return () => { active = false; window.removeEventListener('agent-pi-kb-changed', refresh) }
      }, [sessionId, cwd, revision])
      React.useLayoutEffect(() => {
        const node = panel.current
        const resize = () => {
          const room = node.getBoundingClientRect().bottom - 14
          node.style.maxHeight = Math.max(144, Math.min(380, room)) + 'px'
        }
        const outside = event => { if (!node.contains(event.target)) dismiss(false) }
        resize()
        window.addEventListener('resize', resize)
        document.addEventListener('pointerdown', outside, true)
        document.addEventListener('focusin', outside, true)
        return () => {
          window.removeEventListener('resize', resize)
          document.removeEventListener('pointerdown', outside, true)
          document.removeEventListener('focusin', outside, true)
        }
      }, [])
      const entries = data?.entries || []
      const selected = new Set(task.slugs)
      const save = slugs => { void kb.persistKbTask(sessionId, slugs, entries, cwd).catch(() => {}) }
      const filter = query.trim().toLowerCase()
      const groups = Object.create(null)
      for (const entry of entries) {
        const category = entry.category || '未分类'
        if (filter && ![kbTitle(entry), kbCategoryLabel(category), entry.slug].some(text => text.toLowerCase().includes(filter))) continue
        if (!groups[category]) groups[category] = []
        groups[category].push(entry.category ? entry : { ...entry, category })
      }
      const renderEntry = entry => {
        const checked = selected.has(entry.slug)
        const status = { staged: 'kb.pendingChip', parsing: 'kb.parsingChip', failed: 'kb.failedChip' }[entry.parseStatus]
        return h('label', { key: entry.slug, className: 'ap-kb-option', title: kbTitle(entry) },
          h('input', {
            type: 'checkbox', value: entry.slug, checked, disabled: !!status && !checked,
            onChange: e => save(e.target.checked ? [...task.slugs, entry.slug] : task.slugs.filter(slug => slug !== entry.slug)),
          }),
          h('span', null, kbTitle(entry)),
          status && h('small', null, tAp(status)),
        )
      }
      const categories = sortKbCategories(Object.keys(groups))
      return h('section', {
        className: 'ap-kb-menu', ref: panel, role: 'dialog', 'aria-label': tAp('nav.kb'),
        onKeyDown: event => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.stopPropagation()
            dismiss(true)
          }
        },
      },
        h('header', null, Icon('book', 16), h('strong', null, tAp('nav.kb')),
          h('span', { role: 'status' }, tAp('kb.menuCount', { n: selected.size }), task.status === 'saving' ? ' …' : ''),
          h('button', { type: 'button', disabled: !selected.size, onClick: () => save([]) }, tAp('kb.clear')),
          h('button', { type: 'button', 'aria-label': tAp('create.close'), onClick: () => dismiss(true) }, Icon('x', 14)),
        ),
        h('input', { type: 'search', autoFocus: true, value: query, placeholder: tAp('kb.menuScope'), 'aria-label': tAp('kb.search'), onChange: event => setQuery(event.target.value) }),
        (error || task.status === 'failed') && h('div', { role: 'alert' },
          error || tAp('kb.menuFailed'),
          h('button', { type: 'button', onClick: error ? refresh : () => save(task.slugs) }, tAp('kb.menuRetry')),
        ),
        h('div', { className: 'ap-kb-options', 'aria-busy': !data && !error },
          !data ? (error ? null : '…') : !categories.length ? tAp('kb.menuEmpty') : categories.map(category => {
            const tree = groupKbEntries(groups[category], data.folders, category)
            return h('div', { key: category, role: 'group', 'aria-label': kbCategoryLabel(category) },
              h('h3', null, kbCategoryLabel(category), h('small', null, groups[category].length)),
              tree.folders.filter(row => row.entries.length).map(row => h('div', { key: row.folder.id },
                h('div', { className: 'ap-kb-folder-name' }, Icon('folder', 13), row.folder.name), row.entries.map(renderEntry))),
              tree.loose.map(renderEntry),
            )
          }),
        ),
      )
    }
    scope.slots.inject('conversation.input.overlay', () => scope.slots.register(
      { name: 'conversation.input.overlay', id: 'agent-pi-kb-menu', order: 2 }, MainOverlay,
    ))
  })
}
