import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createBusinessProject } from '../../../packages/business-projects/index.ts'
import { attachHttp } from '../src/http.ts'

test('drawing model route binds the workspace, rechecks the source and exports reviewed components only', async t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-drawing-http-'))
  const server = createServer()
  t.after(async () => {
    server.closeAllConnections()
    if (server.listening) await new Promise(resolve => server.close(resolve))
    rmSync(cwd, { recursive: true, force: true })
  })
  attachHttp({
    webServer: { register: route => server.on('request', route.handler) },
    getAgent: id => id === 'view' ? { session: { header: { cwd } } } : undefined,
  }, 'host')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port
  const url = origin + '/api/agent-pi/engineering/drawing-model?cwd=' + encodeURIComponent(cwd)
  const post = (body: unknown, scope = 'projectId=sample', from = origin) =>
    fetch(url + '&' + scope, { method:'POST', headers:{ 'Content-Type':'application/json', Origin:from }, body:JSON.stringify(body) })
  const list = { action:'list' }
  assert.equal((await post(list)).status, 403)
  assert.equal((await post(list, 'sessionId=missing')).status, 403)
  assert.equal((await post(list, 'sessionId=view', 'https://example.com')).ok, false)
  writeFileSync(join(cwd,'wall.dxf'), [0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1027',9,'$INSUNITS',70,4,0,'ENDSEC',
    0,'SECTION',2,'ENTITIES',0,'LWPOLYLINE',5,'F0',8,'WALL',90,4,70,1,10,0,20,0,10,4000,20,0,10,4000,20,200,10,0,20,200,0,'ENDSEC',0,'EOF',''].join('\n'))
  assert.deepEqual((await (await post(list,'sessionId=view')).json()).files, ['wall.dxf'])
  createBusinessProject({ workspaceRootPath:cwd, module:'engineering', projectId:'sample', rootPath:cwd,
    name:'sample', workflowId:'engineering', createDirectory:false })
  const draft = await (await post({ action:'extract', path:'wall.dxf' })).json()
  assert.equal(draft.items?.length, 1, draft.error)
  Object.assign(draft.items[0], { status:'confirmed', height:3 })
  const receipt = await (await post({ ...draft, action:'export' })).json()
  assert.equal(receipt.totalM3, 2.4, receipt.error)
  assert.match(readFileSync(join(cwd,receipt.ifcPath),'utf8'), /IFCWALL\(/)
  assert.match(readFileSync(join(cwd,receipt.csvPath),'utf8'), /F0/)
})
