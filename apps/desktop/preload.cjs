const { contextBridge, ipcRenderer, webUtils } = require('electron')

// DSH's native workspace flow uses this bridge instead of the Host chooser.
contextBridge.exposeInMainWorld('__DSH_DIRECTORY_PICKER__', {
  pick: () => ipcRenderer.invoke('pick-folder'),
})

contextBridge.exposeInMainWorld('agentPiDesktop', {
  relaunch: () => ipcRenderer.invoke('app-relaunch'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  pickFiles: () => ipcRenderer.invoke('pick-files'),
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file) || '' } catch { return '' }
  },
  printToPdf: (html) => ipcRenderer.invoke('print-to-pdf', html),
  openPath: (path) => ipcRenderer.invoke('open-path', path),
  revealPath: (path) => ipcRenderer.invoke('reveal-path', path),
  appVersion: () => ipcRenderer.invoke('app-version'),
  agentTeamsStatus: () => ipcRenderer.invoke('agent-teams-status'),
  setAgentTeams: (enabled) => ipcRenderer.invoke('set-agent-teams', enabled),
  compactionFallbackStatus: () => ipcRenderer.invoke('compaction-fallback-status'),
  setCompactionFallback: (enabled) => ipcRenderer.invoke('set-compaction-fallback', enabled),
  checkUpdate: () => ipcRenderer.invoke('update-check'),
  downloadUpdate: () => ipcRenderer.invoke('update-download'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  onUpdateProgress: (callback) => {
    const listener = (_event, data) => callback(data)
    ipcRenderer.on('update-progress', listener)
    return () => ipcRenderer.removeListener('update-progress', listener)
  },
})

function mountUpdateIndicator() {
  const host = document.createElement('div')
  host.id = 'agent-pi-desktop-update'
  Object.assign(host.style, { position: 'fixed', left: '15px', bottom: '15px', zIndex: '10000' })
  const button = document.createElement('button')
  button.type = 'button'
  Object.assign(button.style, {
    width: '34px', height: '34px', padding: '0', border: '0', borderRadius: '50%',
    display: 'grid', placeItems: 'center', boxShadow: '0 2px 8px #0f172a55',
  })
  const center = document.createElement('span')
  Object.assign(center.style, {
    width: '28px', height: '28px', borderRadius: '50%', background: '#172434',
    color: '#f8fafc', display: 'grid', placeItems: 'center', font: '600 10px system-ui',
  })
  center.setAttribute('aria-hidden', 'true')
  button.append(center)
  host.attachShadow({ mode: 'closed' }).append(button)

  function render(state) {
    const ready = state?.phase === 'ready'
    if (!state?.background || (!ready && !['downloading', 'installing'].includes(state.phase))) {
      host.remove()
      return
    }
    const percent = Math.min(100, Math.max(0, Math.floor((Number(state.progress) || 0) * 100)))
    const zh = (document.documentElement.lang || 'zh').toLowerCase().startsWith('zh')
    const label = ready
      ? (zh ? '安装更新 ' : 'Install update ') + state.version
      : state.phase === 'installing'
        ? (zh ? '正在验证安装包' : 'Verifying the installer')
        : (zh ? '正在下载更新 ' : 'Downloading update ') + percent + '%'
    host.title = label
    button.setAttribute('aria-label', label)
    button.disabled = !ready
    button.style.cursor = ready ? 'pointer' : 'default'
    button.style.background = 'conic-gradient(#52d0b9 ' + (percent * 3.6) + 'deg, #526173 0)'
    center.style.fontSize = ready ? '19px' : '10px'
    center.textContent = ready ? '↑' : percent + '%'
    if (!host.isConnected) document.body.append(host)
  }

  button.addEventListener('click', (event) => {
    if (event.isTrusted && !button.disabled) {
      void ipcRenderer.invoke('update-install-from-indicator').catch(() => {})
    }
  })
  let receivedProgress = false
  ipcRenderer.on('update-progress', (_event, state) => {
    receivedProgress = true
    render(state)
  })
  void ipcRenderer.invoke('update-status').then(state => {
    if (!receivedProgress) render(state)
  }).catch(() => {})
}

if (typeof document !== 'undefined' && window.top === window && location.protocol === 'http:'
  && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountUpdateIndicator, { once: true })
  } else {
    mountUpdateIndicator()
  }
}
