import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { test } from 'node:test'
import { createDrawingModel, drawingFaces, grossVolume } from '../src/client/engineering-drawing-model.js'
import { createWorkbenchView } from '../src/client/workbench-view.js'

const wall = { id: 'a', type: 'IfcWall', name: 'W1', layer: 'A-WALL', ref: '42', label: 'W1-200',
  x: 1, y: 2, angle: 90, length: 4, width: 0.2, height: null, z: -1, status: 'pending' }

test('plan rotates about the evidence corner and isometric solids require a measured height', () => {
  const { faces } = drawingFaces([wall], 'plan')
  assert.deepEqual(faces[0].points.map(p => p.map(n => Number(n.toFixed(3)))), [
    [1, -2, -1], [1, -6, -1], [0.8, -6, -1], [0.8, -2, -1],
  ])
  assert.equal(drawingFaces([wall], 'iso').faces.length, 1)
  assert.equal(grossVolume(wall), null)
  assert.equal(grossVolume({ ...wall, height: -1 }), null)
  const solid = { ...wall, height: 3 }
  assert.equal(drawingFaces([solid], 'iso').faces.length, 3)
  assert.equal(grossVolume(solid).toFixed(2), '2.40')
})

test('empty engineering workbench supports CAD selection, confirmation, revisioned saves and scanned PDF rectangles', async t => {
  const pnpm = join(import.meta.dirname, '../../../vendor/deepseek-harness/node_modules/.pnpm')
  const dependency = (pkg: string, path = '') => createRequire(import.meta.url)(
    join(pnpm, readdirSync(pnpm).find(name => name.startsWith(pkg + '@'))!, 'node_modules', pkg, path))
  const { JSDOM } = dependency('jsdom')
  const dom = new JSDOM('<div id="root"></div>')
  const { window } = dom, { document } = window
  const globals = { document, window, IS_REACT_ACT_ENVIRONMENT: true }
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else Reflect.deleteProperty(globalThis, key) })
  }
  const React = dependency('react-dom', '../react'), { createElement: h, act } = React
  const root = dependency('react-dom', 'client').createRoot(document.getElementById('root'))
  const calls: any[] = [], opened: any[] = []
  let rejectSave = false
  const api = async (url, cwd, init) => {
    const body = JSON.parse(init.body)
    calls.push({ url, cwd, ...body })
    if (body.action === 'list') return { files: ['A.dxf', 'B.pdf'] }
    if (body.action === 'extract') {
      const source = { path: body.path, unit: body.unit, page: body.page, scale: body.scale }
      if (body.page) {
        const manualRois = body.manualRois || []
        return { source, revision: 'p1', preview: 'data:image/png;base64,AA==', manualRois,
          items: manualRois.map((roi, i) => ({ ...wall, roi, id: 'scan' + i })) }
      }
      return { source, revision: 'r1', items: [wall, { ...wall, id: 'b', name: 'W2', height: 3 }] }
    }
    if (rejectSave) throw new Error('stale revision')
    return { revision: body.source.page ? 'p1' : 'r2', totalM3: 2, modelPath: 'q.json', csvPath: 'q.csv', ifcPath: body.action === 'export' && 'q.ifc' }
  }
  const DrawingModel = createDrawingModel({ React, api, onOpenFile: detail => opened.push(detail) })
  const View = createWorkbenchView({ h, tAp: key => key, Icon: () => null })
  const render = (projectId, locale) => act(async () => {
    const drawingModel = h(DrawingModel, { key: projectId || 'session', cwd: '/work', projectId, sessionId: 's 1', locale })
    root.render(h(View, { module: 'engineering', projects: [], catalog: [], drawingModel }))
  })
  const get = (selector: string) => document.querySelector(selector)
  const button = (text: string) => [...document.querySelectorAll('button')].find(b => b.textContent === text)
  const click = node => act(async () => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true })))
  const change = (selector, value) => act(async () => {
    const node = get(selector)
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')!.set!.call(node, value)
    node.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  try {
    await render('project 1', 'zh-CN')
    assert.match(calls[0].url, /drawing-model\?projectId=project%201$/)
    assert.equal(calls[0].cwd, '/work')
    await change('.dm-source label:nth-child(2) select', 'mm')
    await click(button('生成候选构件'))
    assert.equal(calls.at(-1).unit, 'mm')
    assert.equal(button('确认构件').disabled, true)
    assert.equal(button('导出 IFC').disabled, true)
    await click(button('俯视'))
    await click(get('polygon[data-shape=b]'))
    assert.match(get('tr[aria-selected=true]').textContent, /W2/)
    await click(button('排除'))
    await click(button('W1'))
    assert.match(get('.dm-info').textContent, /A-WALL.*42.*W1-200/)
    await change('.dm-fields label:nth-child(5) input', '2.5')
    await click(button('确认构件'))
    assert.equal(get('.dm-stat strong').textContent, '2 m³')
    await change('.dm-fields input', '修改 W1')
    assert.equal(get('.dm-stat strong').textContent, '0 m³')
    await click(button('确认构件'))
    await click(button('保存核量'))
    assert.equal(calls.at(-1).revision, 'r1')
    assert.deepEqual(calls.at(-1).items.map(item => item.status), ['confirmed', 'excluded'])
    await click(button('导出 IFC'))
    assert.equal(calls.at(-1).revision, 'r2')
    assert.equal(calls.at(-1).items[0].ref, wall.ref)
    await click(button('q.ifc'))
    assert.equal(opened[0].path, 'q.ifc')

    await render(null, 'en')
    assert.match(calls.at(-1).url, /drawing-model\?sessionId=s%201$/)
    await change('.dm-source select', 'B.pdf')
    assert.equal(button('Generate candidates').disabled, true)
    await change('.dm-source input', '3')
    await change('.dm-source label:nth-child(3) input', '100')
    await click(button('Generate candidates'))
    assert.equal(calls.at(-1).page, 3)
    assert.equal(calls.at(-1).scale, 100)
    const draw = async x => {
      await click(button('Draw rectangle'))
      const svg = get('.dm-paper svg')
      svg.getBoundingClientRect = () => ({ width: 100, height: 100, left: 0, top: 0 })
      svg.setPointerCapture = () => {}
      await act(async () => {
        for (const [type, clientX, clientY] of [['pointerdown', x, 75], ['pointerup', x + 25, 25]]) {
          const event = new window.MouseEvent(type, { bubbles: true, clientX, clientY })
          Object.defineProperty(event, 'isPrimary', { value: true })
          svg.dispatchEvent(event)
        }
      })
    }
    await draw(0)
    await click(button('Add selected rectangle'))
    assert.deepEqual(calls.at(-1).manualRois, [[0, 0.25, 0.25, 0.5]])
    await click(button('Open original'))
    assert.equal(opened.at(-1).page, 3)
    await change('.dm-fields input', 'Scan A')
    await draw(50)
    rejectSave = true
    await click(button('Save and add rectangle'))
    assert.equal(calls.at(-1).action, 'save')
    assert.equal(get('.dm-fields input').value, 'Scan A')
    assert.equal(get('[role=alert]').textContent, 'stale revision')
    rejectSave = false
    await click(button('Save and add rectangle'))
    assert.equal(document.querySelectorAll('.dm-name').length, 2)
    assert.equal(calls.at(-2).items[0].name, 'Scan A')
    assert.deepEqual(calls.at(-1).manualRois, [[0, 0.25, 0.25, 0.5], [0.5, 0.25, 0.25, 0.5]])
    await click(button('Save quantities'))
    assert.deepEqual(calls.at(-1).manualRois, calls.at(-2).manualRois)
  } finally {
    await act(async () => root.unmount())
    dom.window.close()
  }
})
