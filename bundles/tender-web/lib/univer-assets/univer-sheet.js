(function () {
  const boot = document.getElementById('app')
  const params = new URLSearchParams(location.search)
  const cwd = params.get('cwd') || ''
  const path = params.get('path') || ''
  const revision = params.has('receiptId')
  const chineseUI = params.get('lang') !== 'en'

  function fail(message) {
    if (!boot) return
    if (revision) {
      // Univer may still be mounting into #app after a selection error.
      boot.style.display = 'none'
      const error = document.createElement('div')
      error.setAttribute('role', 'alert')
      error.className = 'ap-univer-boot error'
      error.textContent = message
      boot.after(error)
      return
    }
    boot.innerHTML = '<div class="ap-univer-boot error"></div>'
    boot.firstChild.textContent = message
    boot.firstChild.setAttribute('role', 'alert')
    window.parent.postMessage({ type: 'ap-univer', event: 'error', message: message }, '*')
  }

  function api(url, init) {
    const next = url + (url.includes('?') ? '&' : '?') + 'cwd=' + encodeURIComponent(cwd)
    return fetch(next, init).then((res) => {
      if (!res.ok) return res.json().catch(() => ({})).then((body) => { throw new Error(body.error || res.statusText) })
      return res.json()
    })
  }

  function notify(event, extra) {
    window.parent.postMessage(Object.assign({ type: 'ap-univer', event: event }, extra || {}), '*')
  }

  if (!cwd || (!revision && !path)) {
    fail('缺少文件路径')
    return
  }
  if (!window.UniverPresets || !window.UniverCore || !window.UniverPresetSheetsCore) {
    fail('Univer 资源未装入。请确认 univer-assets 已随产品包分发。')
    return
  }

  let univerAPI = null
  let dirty = false
  let acceptEdits = false

  function markDirty() {
    if (!acceptEdits || dirty) return
    dirty = true
    notify('dirty', { dirty: true })
  }

  function snapshot() {
    const book = univerAPI && univerAPI.getActiveWorkbook && univerAPI.getActiveWorkbook()
    if (!book) throw new Error('表格还没打开')
    if (typeof book.save === 'function') return book.save()
    if (typeof book.getSnapshot === 'function') return book.getSnapshot()
    throw new Error('当前 Univer 版本没有快照接口')
  }

  function save() {
    return Promise.resolve()
      .then(snapshot)
      .then((workbook) => api('/api/agent-pi/files/save', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: path, univer: workbook }),
      }))
      .then((body) => {
        dirty = false
        notify('saved', { hint: (body && body.hint) || '已保存回原文件' })
        return body
      })
  }

  window.addEventListener('message', (event) => {
    const data = event && event.data
    if (!data || data.type !== 'ap-univer') return
    if (!revision && data.action === 'save') {
      save().catch((err) => notify('error', { message: String(err.message || err) }))
    }
  })

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 's') {
      event.preventDefault()
      if (!revision) save().catch((err) => fail(String(err.message || err)))
    }
  })

  const query = new URLSearchParams({
    sessionId: params.get('sessionId') || '', action:'correction_location', view:'1',
    receiptId: params.get('receiptId') || '', index: params.get('index') || '',
  })
  api(revision ? '/api/agent-pi/professional-task?' + query : '/api/agent-pi/files/univer?path=' + encodeURIComponent(path))
    .then(async (body) => {
      if (revision && (!body.workbook || body.location?.kind !== 'cell' || body.sessionId !== params.get('sessionId')
        || body.sha256 !== params.get('sha256') || !/^[a-f0-9]{64}$/.test(body.sha256))) {
        throw new Error(chineseUI ? '文件版本或修改位置已变化。' : 'The file version or location has changed.')
      }
      const { createUniver } = window.UniverPresets
      const { LocaleType, mergeLocales } = window.UniverCore
      const { UniverSheetsCorePreset } = window.UniverPresetSheetsCore
      const zh = window.UniverPresetSheetsCoreZhCN
      const en = window.UniverPresetSheetsCoreEnUS
      const english = revision && params.get('lang') === 'en'
      const locale = (!english && zh && (LocaleType.ZH_CN || LocaleType.ZH_Hans)) || LocaleType.EN_US
      const localePack = english ? en : zh || en || {}
      document.documentElement.style.cssText = 'height:100%;overflow:hidden'
      document.body.style.cssText = 'height:100%;margin:0;overflow:hidden'
      if (boot) boot.style.cssText = 'height:100%;width:100%;min-height:0;overflow:hidden'
      const created = createUniver({
        locale: locale,
        locales: { [locale]: mergeLocales(localePack) },
        presets: [UniverSheetsCorePreset({
          container: 'app',
          header: !revision,
          toolbar: !revision,
          formulaBar: true,
          contextMenu: !revision,
          ribbonType: 'classic',
          footer: {
            sheetBar: true,
            statisticBar: true,
            menus: true,
            zoomSlider: true,
          },
        })],
      })
      univerAPI = created.univerAPI
      const snapshot = Object.assign({}, body.workbook || {}, { name: path || body.workbook?.name, locale: locale })
      if (!snapshot.sheetOrder && snapshot.sheets) snapshot.sheetOrder = Object.keys(snapshot.sheets)
      if (revision) boot.inert = true
      univerAPI.createWorkbook(snapshot)
      if (revision) {
        const book = univerAPI.getActiveWorkbook()
        const location = body.location
        const sheet = book.getSheetByName(location.sheet)
        if (!sheet || !/^[A-Z]+[1-9][0-9]*$/.test(location.cell)) throw new Error(english ? 'The worksheet or cell could not be found.' : '未找到指定的工作表或单元格。')
        const range = sheet.getRange(location.cell)
        const position = range.getRange()
        const data = snapshot.sheets[sheet.getSheetId()]
        const value = data?.cellData?.[position.startRow]?.[position.startColumn]
        if (!data || position.startRow >= data.rowCount || position.startColumn >= data.columnCount
          || (location.change === 'cleared' ? (value?.f || value?.v != null && value.v !== '') : !value)) {
          throw new Error(english ? 'The changed cell is outside this preview or no longer matches.' : '修改单元格超出预览范围或内容已变化。')
        }
        // The scrolling controller is registered at Univer's Rendered stage.
        await new Promise((resolve, reject) => {
          let subscription
          const timeout = setTimeout(() => {
            subscription?.dispose()
            reject(new Error(english ? 'The worksheet did not finish rendering.' : '工作表未能完成渲染。'))
          }, 15000)
          subscription = univerAPI.addEvent(univerAPI.Event.LifeCycleChanged, ({stage}) => {
            if (stage < window.UniverCore.LifecycleStages.Rendered) return
            clearTimeout(timeout)
            subscription?.dispose()
            resolve()
          })
        })
        await book.getWorkbookPermission().setReadOnly()
        book.setActiveSheet(sheet)
        range.activate()
        // Keep nearby headings visible unless their dimensions fill the viewport.
        const painted = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const targetVisible = () => {
          const visible = sheet.getVisibleRange()
          return visible && position.startRow >= visible.startRow && position.startRow <= visible.endRow
            && position.startColumn >= visible.startColumn && position.startColumn <= visible.endColumn
        }
        sheet.scrollToCell(Math.max(0, position.startRow - 2), Math.max(0, position.startColumn - 1), 0)
        await painted()
        if (!targetVisible()) {
          sheet.scrollToCell(position.startRow, position.startColumn, 0)
          await painted()
        }
        const active = book.getActiveRange()
        if (book.getActiveSheet()?.getSheetId() !== sheet.getSheetId()
          || active?.getRange().startRow !== position.startRow || active.getRange().startColumn !== position.startColumn
          || !targetVisible()) {
          throw new Error(english ? 'The worksheet could not select the changed cell.' : '工作表未能选中修改单元格。')
        }
        boot.inert = false
        const status = document.createElement('div')
        status.setAttribute('role','status')
        status.style.cssText = 'padding:5px 12px;font:13px/1.5 system-ui;background:#f1f5fa;color:#182c41'
        status.textContent = (english ? 'Changed cell · ' : '修改单元格 · ') + location.sheet + '!' + location.cell
        document.body.style.display = 'flex'
        document.body.style.flexDirection = 'column'
        boot.style.flex = '1'
        boot.style.minHeight = '0'
        boot.before(status)
        return
      }
      window.setTimeout(() => {
        acceptEdits = true
        if (univerAPI.addEvent && univerAPI.Event) {
          const Event = univerAPI.Event
          ;['SheetValueChanged', 'CommandExecuted'].forEach((name) => {
            if (Event[name]) {
              try { univerAPI.addEvent(Event[name], markDirty) } catch (_err) { /* older facade */ }
            }
          })
        }
        boot.addEventListener('input', markDirty, true)
        const book = univerAPI.getActiveWorkbook && univerAPI.getActiveWorkbook()
        let sheets = []
        try {
          const live = book && book.getSheets && book.getSheets()
          if (live && live.length) {
            sheets = live.map((sheet) => {
              if (sheet && typeof sheet.getSheetName === 'function') return sheet.getSheetName()
              if (sheet && typeof sheet.getName === 'function') return sheet.getName()
              return (sheet && sheet.name) || ''
            }).filter(Boolean)
          }
        } catch (_err) { /* facade variance */ }
        if (!sheets.length && snapshot.sheetOrder) {
          sheets = snapshot.sheetOrder.map((id) => (snapshot.sheets && snapshot.sheets[id] && snapshot.sheets[id].name) || id)
        }
        notify('ready', { sheets: sheets })
      }, 400)
    })
    .catch((err) => fail(String(err.message || err)))
})()
