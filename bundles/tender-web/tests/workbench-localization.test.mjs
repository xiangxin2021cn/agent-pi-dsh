import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { WORKFLOWS } from '../../tender-host/src/workflows.ts'
import { localizeWorkbenchCopy } from '../src/client/locales/workbench-chrome.js'
import { stageGate, stageHint, stageLabel } from '../src/client/locales/workbench-stages.js'
import { localizeDepthCopy } from '../src/client/locales/professional-depth.js'

test('English workbench copy covers every translated project-view literal', () => {
  const source = readFileSync(new URL('../src/client/index.js', import.meta.url), 'utf8')
  const keys = [...source.matchAll(/workbenchText\('((?:\\.|[^'\\])*)'\)/g)].map((match) => match[1])
  assert.ok(keys.length > 170)
  for (const key of keys) assert.doesNotMatch(localizeWorkbenchCopy(key, 'en'), /[\u3400-\u9fff]/u, key)
  assert.equal(localizeWorkbenchCopy('客户填写的中文要求', 'en'), '客户填写的中文要求')
  assert.equal(localizeWorkbenchCopy('流程监控', 'zh'), '流程监控')
})

test('professional-depth controls have English copy for every localized literal', () => {
  const source = readFileSync(new URL('../src/client/professional-depth.js', import.meta.url), 'utf8')
  const keys = [...source.matchAll(/\bt\('((?:\\.|[^'\\])*)'\)/g)].map((match) => match[1])
  assert.ok(keys.length > 40)
  for (const key of keys) assert.doesNotMatch(localizeDepthCopy(key, 'en'), /[\u3400-\u9fff]/u, key)
  assert.equal(localizeDepthCopy('客户自填内容', 'en'), '客户自填内容')
})

test('built-in stages and approval gates translate without altering customer edits', () => {
  const [, analysis, decision, stage] = WORKFLOWS.tender.stages
  assert.equal(stageLabel(analysis, 'zh'), '招标文件解析')
  assert.match(stageHint(decision, 'en'), /analysis workpaper/)
  assert.match(stageGate(decision, 'promptZh', 'en'), /whether to bid and proceed to pricing/)
  assert.equal(stageLabel(stage, 'en'), 'Pricing scope and assumptions')
  assert.match(stageHint(stage, 'en'), /currency/)
  assert.equal(stageGate(stage, 'approveLabelZh', 'en'), 'Confirm scope and continue')
  assert.equal(stageLabel(stage, 'zh'), '报价范围与基准确认')
  const edited = { ...stage, labelZh: '客户自定义阶段', hintZh: '客户自定义提示' }
  assert.equal(stageLabel(edited, 'en'), '客户自定义阶段')
  assert.equal(stageHint(edited, 'en'), '客户自定义提示')
})
