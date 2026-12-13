import assert from 'node:assert/strict'
import { test } from 'node:test'
import { positionKbCommand } from '../src/client/kb-composer.js'

test('knowledge uses the file group in the keyboard and pointer list, preserving search and disposal', async () => {
  const rows = Object.freeze([
    { name: 'file', section: '添加' }, { name: 'goal', section: '添加' },
    { name: 'permission', section: '指令' }, { name: 'knowledge-base', section: '指令' },
  ])
  const candidates = async () => rows
  const source = { trigger: '/', name: 'command', candidates }
  const dispose = positionKbCommand({ live: { sources: [source] } })
  const result = await source.candidates({}, { query: '' })
  assert.deepEqual(result.map(row => row.name), ['file', 'knowledge-base', 'goal', 'permission'])
  assert.equal(result[1].section, '添加')
  assert.equal(rows[3].section, '指令')
  assert.equal(await source.candidates({}, { query: 'k' }), rows)
  dispose()
  assert.equal(source.candidates, candidates)
  assert.equal(positionKbCommand({}), undefined)
})
