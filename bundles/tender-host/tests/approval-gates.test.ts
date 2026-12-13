import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { BusinessProjectRecord } from '../../../packages/business-projects/index.ts'
import {
  acceptStageGaps,
  completeSetup,
  completeStage,
  inspectBoard,
  prepareStage,
  projectReality,
  recordProjectUserRequirement,
  reviewStageGaps,
  stageAvailability,
  decideApprovalStage,
  resumeUnfinished,
  saveBoard,
} from '../src/orchestration.ts'
import { loadStageMemorySnapshot } from '../src/stage-memory.ts'
import { evidencePolicy } from '../src/evidence.ts'
import { officialStageDir } from '../src/outputs.ts'
import { WORKFLOWS } from '../src/workflows.ts'
import { saveUserModule, workflowToModuleFile } from '../src/modules.ts'
import { capabilityStatus, initTenderWorkspace, workspacePaths } from '../src/workspace.ts'

function project(cwd: string): BusinessProjectRecord {
  return {
    schemaVersion: 1,
    projectId: 'approval-bid',
    module: 'tender',
    name: 'Approval bid',
    rootPath: cwd,
    workflowId: 'tender-main',
    inputPaths: [join(cwd, 'tender.md')],
    createdAt: '2026-08-29T00:00:00.000Z',
    updatedAt: '2026-08-29T00:00:00.000Z',
  }
}

function setup(cwd: string, record: BusinessProjectRecord): void {
  writeFileSync(record.inputPaths[0]!, '# tender')
  initTenderWorkspace(cwd, record.projectId, { id: record.projectId, title: record.name, status: 'active' })
  saveBoard(cwd, {
    schemaVersion: 2,
    projectId: record.projectId,
    module: record.module,
    currentStageId: 'project-setup',
    stages: {
      'project-setup': {
        stageId: 'project-setup',
        status: 'done',
        tasks: [],
        updatedAt: '2026-08-29T00:00:00.000Z',
        completedAt: '2026-08-29T00:00:00.000Z',
      },
    },
    updatedAt: '2026-08-29T00:00:00.000Z',
  })
}

function acceptAnalysis(cwd: string, record: BusinessProjectRecord): void {
  const stage = 'tender-document-analysis'
  const dir = officialStageDir(cwd, record.projectId, stage)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, '投标分析底稿.md'), '# 已识别风险\n- 履约保函有效期需要澄清。')
  acceptStageGaps(cwd, record, stage, reviewStageGaps(cwd, record, stage).fingerprint)
}

function writeDecisionMemo(cwd: string, projectId: string): void {
  const dir = officialStageDir(cwd, projectId, 'bid-risk-decision')
  mkdirSync(dir, { recursive: true })
  writeFileSync(
    join(dir, '投标决策与重大风险评估.md'),
    '# 投标决策与重大风险评估\n\n' + '资格、评分、合同、保函、风险、缺口和投标条件。'.repeat(30),
  )
}

test('tender workflow is seven stages with three explicit user gates', () => {
  assert.deepEqual(WORKFLOWS.tender.stages.map((stage) => stage.id), [
    'project-setup',
    'tender-document-analysis',
    'bid-risk-decision',
    'pricing-basis-freeze',
    'boq-five-step-pricing',
    'planning-and-submission',
    'submission-compliance-freeze',
  ])
  assert.deepEqual(
    WORKFLOWS.tender.stages.filter((stage) => stage.approvalGate).map((stage) => stage.id),
    ['bid-risk-decision', 'pricing-basis-freeze', 'submission-compliance-freeze'],
  )
})

test('model completion stops at the bid decision until the user approves', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-approval-'))
  const record = project(cwd)
  setup(cwd, record)
  assert.throws(() => decideApprovalStage(cwd, record, 'bid-risk-decision', 'approved'), /招标文件解析/)
  assert.match(prepareStage(cwd, record, 'bid-risk-decision').blocked || '', /招标文件解析/)
  acceptAnalysis(cwd, record)
  const decision = resumeUnfinished(cwd, record)
  assert.match(decision.draft || '', /履约保函有效期需要澄清/)
  assert.equal(resumeUnfinished(cwd, record).alreadyDispatched, true)
  assert.throws(() => reviewStageGaps(cwd, record, 'bid-risk-decision'), /请先完成/)
  assert.match(prepareStage(cwd, record, 'pricing-basis-freeze').blocked || '', /投标决策与重大风险/)
  writeDecisionMemo(cwd, record.projectId)

  assert.throws(
    () => completeStage(cwd, record, 'bid-risk-decision'),
    /等待用户人工决策/,
  )
  const waiting = resumeUnfinished(cwd, record)
  assert.equal(waiting.stageId, 'bid-risk-decision')
  assert.match(waiting.blocked ?? '', /主对话.*确认投标/)
  assert.match(waiting.blocked ?? '', /工作台.*同一决策/)

  const decided = decideApprovalStage(cwd, record, 'bid-risk-decision', 'approved')
  assert.equal(decided.state.status, 'done')
  assert.equal(decided.state.approval?.decision, 'approved')
  assert.equal(resumeUnfinished(cwd, record).stageId, 'pricing-basis-freeze')
})

test('the user can review a concise risk memo but cannot approve an empty one', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-short-memo-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const record = project(cwd)
  setup(cwd, record)
  acceptAnalysis(cwd, record)
  const stage = 'bid-risk-decision'
  const dir = officialStageDir(cwd, record.projectId, stage)
  mkdirSync(dir, { recursive: true })
  const memo = join(dir, '投标决策与重大风险评估.md')
  writeFileSync(memo, '   \n  ')
  assert.throws(() => decideApprovalStage(cwd, record, stage, 'approved'), /请先完成/)
  writeFileSync(memo, '资格已核实。履约保函额度待确认，建议有条件参与。')
  assert.equal(decideApprovalStage(cwd, record, stage, 'approved').state.approval?.decision, 'approved')
})

test('a future pricing instruction cannot skip analysis or the human decision', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-later-requirement-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const record = project(cwd)
  setup(cwd, record)
  recordProjectUserRequirement(cwd, record, { stageId: 'pricing-basis-freeze', sessionId: 'main', text: '后续报价单独列示保函费用。' })
  assert.equal(resumeUnfinished(cwd, record).stageId, 'tender-document-analysis')
  acceptAnalysis(cwd, record)
  writeDecisionMemo(cwd, record.projectId)
  assert.match(resumeUnfinished(cwd, record).blocked || '', /确认投标/)
  decideApprovalStage(cwd, record, 'bid-risk-decision', 'approved')
  assert.match(resumeUnfinished(cwd, record).draft || '', /后续报价单独列示保函费用/)
})

test('rejecting the bid decision persists a blocked stop state', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-reject-'))
  const record = project(cwd)
  setup(cwd, record)
  acceptAnalysis(cwd, record)
  writeDecisionMemo(cwd, record.projectId)

  const rejected = decideApprovalStage(cwd, record, 'bid-risk-decision', 'rejected', '商业风险不可接受')
  assert.equal(rejected.state.status, 'blocked')
  assert.equal(rejected.state.approval?.decision, 'rejected')
  assert.match(resumeUnfinished(cwd, record).blocked ?? '', /商业风险不可接受/)
  assert.throws(() => reviewStageGaps(cwd, record, 'bid-risk-decision'), /商业风险不可接受/)
  assert.equal(prepareStage(cwd, record, 'bid-risk-decision').draft, '')
})

test('human gap acceptance preserves pending checks across resume without approving a price or final submission', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-tender-gap-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const record = project(cwd)
  setup(cwd, record)
  const analysis = 'tender-document-analysis'
  const initial = resumeUnfinished(cwd, record)
  assert.equal(initial.stageId, analysis)
  const preview = reviewStageGaps(cwd, record, analysis)
  assert.match(preview.gaps.join(' '), /boq_reconciliation/)
  const dir = officialStageDir(cwd, record.projectId, analysis)
  mkdirSync(dir, { recursive: true })
  const report = join(dir, '服务投标范围.md')
  writeFileSync(report, '本次仅编制技术响应。无需工程量清单。')
  assert.throws(() => acceptStageGaps(cwd, record, analysis, preview.fingerprint), /已变化/)
  for (const stageId of [analysis, 'pricing-basis-freeze', 'boq-five-step-pricing', 'planning-and-submission']) {
    const review = reviewStageGaps(cwd, record, stageId)
    const accepted = acceptStageGaps(cwd, record, stageId, review.fingerprint)
    assert.equal(accepted.state.approval, undefined)
    assert.deepEqual(accepted.state.gapAcceptance?.gaps, review.gaps)
    assert.equal(inspectBoard(cwd, record).stages[stageId].status, 'done')
    assert.equal(prepareStage(cwd, record, stageId).draft, '')
    assert.equal(projectReality(cwd, record).stages.find(row => row.stageId === stageId)?.needsQc, false)
    const next = resumeUnfinished(cwd, record)
    assert.notEqual(next.stageId, stageId)
    assert.match(next.draft || '', /带缺口继续/)
    if (stageId === analysis) {
      assert.equal(next.stageId, 'bid-risk-decision')
      assert.match(next.draft || '', /boq_reconciliation/)
      writeDecisionMemo(cwd, record.projectId)
      decideApprovalStage(cwd, record, 'bid-risk-decision', 'approved')
    }
  }
  const board = inspectBoard(cwd, record)
  assert.ok(board.stages[analysis].tasks.some(row => row.status !== 'done'))
  const handoff = loadStageMemorySnapshot(cwd, record).stages[analysis].handoff
  assert.match(handoff.contextCapsule, /带缺口继续/)
  assert.equal(handoff.revision, 1)
  assert.equal(evidencePolicy(cwd, record.projectId).webDiligenceAuthorized, false)
  const final = 'submission-compliance-freeze'
  assert.equal(board.currentStageId, final)
  assert.equal(stageAvailability(cwd, record, board)[final].canReviewGaps, false)
  assert.throws(() => reviewStageGaps(cwd, record, final))
  assert.throws(() => decideApprovalStage(cwd, record, final, 'approved'))
  writeFileSync(report, '已改为供货标，需复核报价口径。')
  const updated = inspectBoard(cwd, record)
  assert.equal(updated.stages[analysis].status, 'blocked')
  assert.equal(updated.stages[analysis].gapAcceptance, undefined)
  assert.equal(updated.stages['pricing-basis-freeze'].status, 'blocked')
  assert.equal(updated.stages['bid-risk-decision'].approval, undefined)
  assert.equal(updated.currentStageId, analysis)
  acceptAnalysis(cwd, record)
  assert.equal(stageAvailability(cwd, record)['bid-risk-decision'].canApprove, false)
  assert.throws(() => decideApprovalStage(cwd, record, 'bid-risk-decision', 'approved'), /本轮招标文件解析/)
  assert.match(resumeUnfinished(cwd, record).draft || '', /已有风险评估早于本轮解析/)
  assert.equal(resumeUnfinished(cwd, record).alreadyDispatched, true)
  writeFileSync(join(officialStageDir(cwd, record.projectId, 'bid-risk-decision'), '投标决策与重大风险评估.md'), '按新版供货范围复核，保函待澄清。')
  assert.equal(decideApprovalStage(cwd, record, 'bid-risk-decision', 'approved').state.status, 'done')
})

test('partial setup admits only actual inputs and leaves missing files unresolved', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-tender-setup-gaps-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const record = project(cwd)
  initTenderWorkspace(cwd, record.projectId, { id: record.projectId, title: record.name })
  record.inputPaths.push(join(cwd, 'missing.pdf'))
  assert.ok(completeSetup(cwd, record).blocked)
  assert.throws(() => reviewStageGaps(cwd, record, 'project-setup'), /真实可读取/)
  writeFileSync(record.inputPaths[0], '# Tender notice')
  assert.ok(completeSetup(cwd, record).blocked)
  const preview = reviewStageGaps(cwd, record, 'project-setup')
  assert.match(preview.gaps.join(' '), /missing.pdf/)
  acceptStageGaps(cwd, record, 'project-setup', preview.fingerprint)
  assert.equal(resumeUnfinished(cwd, record).stageId, 'tender-document-analysis')
  assert.equal(inspectBoard(cwd, record).stages['project-setup'].tasks[1].status, 'error')
  record.inputPaths.push(join(cwd, 'addendum.txt'))
  const changed = inspectBoard(cwd, record).stages['project-setup']
  assert.equal(changed.status, 'blocked')
  assert.equal(changed.gapAcceptance, undefined)
  assert.match(changed.blockedReason || '', /登记资料清单已变更/)
})

test('final submission freeze requires the structured submission audit to be ready', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-final-freeze-'))
  const moduleRoot = mkdtempSync(join(tmpdir(), 'ap-final-module-'))
  const previousRoot = process.env.AGENT_PI_MODULES_ROOT
  process.env.AGENT_PI_MODULES_ROOT = moduleRoot
  try {
    saveUserModule(workflowToModuleFile(WORKFLOWS.tender!, 'tender-proven', '已验证投标范式'))
    const record = { ...project(cwd), module: 'tender-proven', workflowId: 'tender-proven-main' }
    setup(cwd, record)
    acceptAnalysis(cwd, record)
    writeDecisionMemo(cwd, record.projectId)
    const bid = decideApprovalStage(cwd, record, 'bid-risk-decision', 'approved')
    const now = '2026-08-30T00:00:00.000Z'
    const stages = Object.fromEntries(WORKFLOWS.tender.stages.map((stage) => [stage.id, {
      stageId: stage.id,
      status: stage.id === 'submission-compliance-freeze' ? 'running' : 'done',
      tasks: [],
      updatedAt: now,
      completedAt: stage.id === 'submission-compliance-freeze' ? undefined : now,
    }])) as Parameters<typeof saveBoard>[1]['stages']
    saveBoard(cwd, {
      schemaVersion: 2,
      projectId: record.projectId,
      module: record.module,
      currentStageId: 'submission-compliance-freeze',
      stages: { ...stages, ...bid.board.stages },
      updatedAt: now,
    })

    const outputDir = officialStageDir(cwd, record.projectId, 'submission-compliance-freeze')
    mkdirSync(outputDir, { recursive: true })
    writeFileSync(
      join(outputDir, '投标提交合规与冻结记录.md'),
      '# 投标提交合规与冻结记录\n\n' + '资格、签字、价格、技术、介质、截止时间与 maker-checker 核对记录。'.repeat(20),
    )

    const index = capabilityStatus(cwd, record.projectId).index
    for (const entry of index.capabilities) {
      if (entry.capability === 'submission_documents' || entry.capability === 'bidder_commitments') {
        entry.readiness = 'ready'
        entry.stale = false
      }
    }
    writeFileSync(workspacePaths(cwd, record.projectId).index, `${JSON.stringify(index, null, 2)}\n`)

    assert.throws(
      () => decideApprovalStage(cwd, record, 'submission-compliance-freeze', 'approved'),
      /submission_audit: not_ready/,
    )
  } finally {
    if (previousRoot === undefined) delete process.env.AGENT_PI_MODULES_ROOT
    else process.env.AGENT_PI_MODULES_ROOT = previousRoot
  }
})
