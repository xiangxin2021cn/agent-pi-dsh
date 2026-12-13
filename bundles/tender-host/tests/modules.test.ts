import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateModuleFile, workflowFor, workflowToModuleFile } from '../src/modules.ts'
import { WORKFLOWS } from '../src/workflows.ts'

test('copying the tender workflow preserves professional review and human approval gates', () => {
  const file = workflowToModuleFile(WORKFLOWS.tender!, 'tender-copy', '投标流程副本')
  const validated = validateModuleFile(file)

  assert.equal(validated.controlProfile, 'tender')

  assert.deepEqual(
    validated.stages.filter((stage) => stage.approvalGate).map((stage) => stage.id),
    ['bid-risk-decision', 'pricing-basis-freeze', 'submission-compliance-freeze'],
  )
  assert.equal(
    validated.stages.find((stage) => stage.id === 'boq-five-step-pricing')?.reviewPolicy,
    'risk-based',
  )
  assert.equal(
    validated.stages.find((stage) => stage.id === 'pricing-basis-freeze')?.approvalGate?.approveLabelZh,
    '确认范围，继续',
  )
})

test('module validation rejects unknown review policies', () => {
  const file = workflowToModuleFile(WORKFLOWS.tender!, 'tender-review-bad', '错误审查策略')
  const stage = file.stages.find((item) => item.id === 'boq-five-step-pricing')!
  ;(stage as { reviewPolicy?: string }).reviewPolicy = 'random'

  assert.throws(() => validateModuleFile(file), /reviewPolicy 必须是 all \| risk-based/)
})

test('the legacy tender sequence is upgraded on read for snapshots and module copies', () => {
  const workflow = structuredClone(WORKFLOWS.tender)
  const [, analysis, bid, pricing] = workflow.stages
  workflow.stages.splice(1, 2, bid, analysis)
  bid.consumes = [{ kind: 'handoff', stageId: 'project-setup' }]
  bid.approvalGate!.promptZh = '请确认是否接受本轮投标建议并进入招标分析。'
  bid.labelZh = '项目投标评估'
  analysis.consumes!.push({ kind: 'handoff', stageId: bid.id })
  pricing.consumes = [{ kind: 'handoff', stageId: analysis.id }]
  const before = structuredClone(workflow)
  const snapshot = workflowFor({
    schemaVersion: 1, module: 'tender', projectId: 'legacy', workflowId: 'tender-main', workflowSnapshot: workflow,
    name: 'Legacy', rootPath: '.', inputPaths: [], createdAt: '', updatedAt: '',
  })
  const copy = validateModuleFile(workflowToModuleFile(workflow, 'old-copy'))
  for (const result of [snapshot, copy]) {
    assert.deepEqual(result.stages.map(row => row.id), WORKFLOWS.tender.stages.map(row => row.id))
    assert.equal(result.stages[2].labelZh, '项目投标评估')
    assert.match(result.stages[2].approvalGate!.promptZh, /报价范围与基准确认/)
    for (const index of [1, 2, 3]) assert.deepEqual(result.stages[index].consumes, WORKFLOWS.tender.stages[index].consumes)
  }
  assert.deepEqual(workflow, before)
})

test('module validation requires complete approval gate labels', () => {
  const file = workflowToModuleFile(WORKFLOWS.tender!, 'tender-gate-bad', '错误审批门禁')
  const stage = file.stages.find((item) => item.id === 'pricing-basis-freeze')!
  stage.approvalGate = { promptZh: '请确认', approveLabelZh: '' }

  assert.throws(() => validateModuleFile(file), /approvalGate\.approveLabelZh 不能为空/)
})

test('tender control profile rejects a lookalike workflow that drops canonical hard-gate stages', () => {
  const file = workflowToModuleFile(WORKFLOWS.tender!, 'tender-lookalike', '伪投标流程')
  file.stages = file.stages.filter((stage) => stage.id !== 'submission-compliance-freeze')
  if (file.bindingAreaByStage) delete file.bindingAreaByStage['submission-compliance-freeze']

  assert.throws(
    () => validateModuleFile(file),
    /controlProfile=tender 必须保留内置投标阶段 id 及顺序/,
  )
})

test('copying a workflow preserves machine-readable stage dependencies', () => {
  const file = workflowToModuleFile(WORKFLOWS.tender!, 'tender-memory-copy', '投标记忆副本')
  const pricing = file.stages.find((stage) => stage.id === 'boq-five-step-pricing')
  assert.deepEqual(pricing?.consumes, WORKFLOWS.tender.stages.find((stage) => stage.id === 'boq-five-step-pricing')?.consumes)
  const normalized = validateModuleFile(file)
  assert.deepEqual(normalized.stages.find((stage) => stage.id === 'boq-five-step-pricing')?.consumes, pricing?.consumes)
})

test('module validation rejects a handoff dependency on the current or future stage', () => {
  assert.throws(() => validateModuleFile({
    schemaVersion: 1,
    id: 'bad-memory-order',
    labelZh: '错误依赖',
    stages: [
      { id: 'first', labelZh: '第一步', prompt: '先做', consumes: [{ kind: 'handoff', stageId: 'second' }] },
      { id: 'second', labelZh: '第二步', prompt: '再做' },
    ],
  }), /必须引用当前阶段之前的阶段/)
})
