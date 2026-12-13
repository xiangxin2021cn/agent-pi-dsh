import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createBusinessProject } from '../../../packages/business-projects/index.ts'
import { WorkbenchRegistry } from '../../../packages/business-projects/workbench-registry.ts'
import { apply as delivery } from '../../workbench-delivery/src/index.ts'
import { apply as investment } from '../../workbench-investment/src/index.ts'
import { auditWorkpapers } from '../../workbench/src/domain-audit.ts'
import { registerBusinessActivation } from '../src/business-activation.ts'
import { bindProjectSession } from '../src/orchestration.ts'
import { WORKFLOWS } from '../src/workflows.ts'

const project = { id: 'demo', title: 'Demo', status: 'active' }
const evidenceRefs = [{ kind: 'source', sourceId: 'contract', page: 4 }]
const source = { id: 'contract', name: 'Contract', path: 'contract.pdf', kind: 'contract', status: 'active', sha256: 'a'.repeat(64) }
const validate = (domain: 'delivery' | 'investment', workspace: unknown, packs = {}) =>
  auditWorkpapers(domain, project.id, { action: 'validate', json: JSON.stringify({ workspace, packs }) }) as any

test('both domain plugins expose only their own read-only audit inside the bound session', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'ap-domain-audit-'))
  const tools: any[] = []
  const ctx = { workbench: new WorkbenchRegistry(), effect: (install: Function) => install(), tools: { register: (tool: any) => tools.push(tool) } }
  delivery(ctx)
  investment(ctx)
  assert.deepEqual(tools.map(tool => tool.name), ['delivery_audit', 'investment_audit'])
  const listeners = new Map<string, Function>()
  registerBusinessActivation({ tools: { getAll: () => tools }, on: (event, fn) => listeners.set(event, fn) })
  let denied: string[] = []
  for (const domain of ['delivery', 'investment'] as const) {
    const agent = { session: { id: domain, header: { cwd } }, ctx: { tools: { restrict({ deny }: { deny: string[] }) { denied = deny; return () => { denied = [] } } } } }
    const tool = tools.find(item => item.name === domain + '_audit')
    listeners.get('agent/created')!({ agent })
    assert.equal(denied.length, 2)
    await assert.rejects(tool.execute({ action: 'schema' }, { agent }), /bound/)
    const workflow = WORKFLOWS[domain]
    const record = createBusinessProject({ workspaceRootPath: cwd, rootPath: cwd, module: domain, name: domain, projectId: domain, workflowId: workflow.id, createDirectory: false })
    bindProjectSession(cwd, record, domain)
    listeners.get('agent/pre-step')!({ agent })
    assert.deepEqual(denied, [domain === 'investment' ? 'delivery_audit' : 'investment_audit'])
    const result = await tool.execute({ action: 'schema' }, { agent })
    assert.equal(result.projectId, domain)
    assert.equal(result.capabilities.length, domain === 'investment' ? 6 : 7)
    for (const capability of result.capabilities) {
      assert.equal((await tool.execute({ action: 'schema', capability }, { agent })).schema.type, 'object')
    }
    await assert.rejects(tool.execute({ action: 'validate', json: '{"workspace":{"project":{"id":"other"}}}' }, { agent }), /current project/)
    assert.deepEqual(workflow.stages[1].consumes, [{ kind: 'handoff', stageId: domain + '-setup' }])
    for (const stage of workflow.stages) {
      assert.ok(stage.prompt.includes(tool.name))
      assert.equal(stage.approvalGate, undefined)
      for (const slug of stage.skillSlugs) {
        const skill = readFileSync(new URL('../../../skills/' + slug + '/SKILL.md', import.meta.url), 'utf8')
        assert.ok(skill.includes(tool.name), slug)
        assert.doesNotMatch(skill, /(?:investment|delivery)_(?:workspace|capability)/)
      }
    }
  }
})

test('scope and progress reconcile against one cutoff and reject future actuals or snapshot-only baselines', () => {
  const fixture = (folder: string) => JSON.parse(readFileSync(new URL('../../../packages/business-core/src/delivery/capabilities/' + folder + '/fixtures/complete.json', import.meta.url), 'utf8'))
  const scope = fixture('contract-scope')
  scope.scopeItems[0].evidenceRefs = evidenceRefs
  const progress = fixture('programme-progress')
  const packs = { contract_scope: scope, programme_progress: progress }
  const workspace = { schemaVersion: 1, revision: 2, project: { ...project, dataDate: progress.dataDate },
    sources: ['contract', 'progress', 'programme'].map(id => ({ ...source, id })),
    snapshots: [{ id: 'kb', producerPlugin: 'knowledge', producerWorkspaceId: 'kb', producerRevision: 1, managedArtifactPath: 'kb.json',
      contentSha256: 'b'.repeat(64), approvalState: 'approved', importedAt: '2026-07-10T00:00:00Z', userConfirmed: true }],
    baselines: ['contract', 'scope', 'schedule'].map(kind => ({ id: kind, kind, title: kind, status: 'approved', evidenceRefs })) }
  assert.equal(validate('delivery', workspace, packs).readiness, 'ready')
  assert.deepEqual(validate('delivery', workspace, { programme_progress: progress }).checks[0].missing, ['contract_scope'])
  progress.activities[0].actualStart = '2026-07-13'
  const failed = validate('delivery', workspace, packs)
  assert.equal(failed.readiness, 'not_ready')
  assert.equal(failed.checks[1].issues[0].code, 'actual_after_data_date')
  const baselines = [{ ...workspace.baselines[0], evidenceRefs: [{ kind: 'snapshot', snapshotId: 'kb' }] }]
  assert.equal(validate('delivery', { ...workspace, baselines }).core.issues[0].code, 'baseline_direct_evidence_missing')
})

test('valuation scenarios require traceable assumptions and metrics; upstream workpapers cannot be skipped', () => {
  const workspace = { schemaVersion: 1, revision: 2, project: { ...project, stage: 'screening', baseCurrency: 'USD', valuationDate: '2026-07-12' },
    sources: [{ ...source, kind: 'mandate' }], snapshots: [], assumptionSets: [{ id: 'base', title: 'Base', status: 'approved', evidenceRefs }] }
  const pack = (...categories: string[]) => ({ reviewStatus: 'reviewed', findings: categories.map(id => ({ id, category: id, title: id, conclusion: id, evidenceRefs, status: 'verified', confidence: 'confirmed' })),
    assumptions: [{ id: 'rate', name: 'Rate', value: '10', unit: '%', evidenceRefs, status: 'approved' }],
    metrics: [{ id: 'npv', name: 'NPV', value: '10', unit: 'USD', evidenceRefs, status: 'verified' }],
    risks: [], approvals: [], scenarios: [{ id: 'base', name: 'Base', status: 'reviewed', assumptionIds: ['rate'], metricIds: ['npv'] }] })
  const financial_valuation = pack('capex', 'opex', 'revenue', 'valuation')
  const packs = { mandate_screening: pack('mandate', 'opportunity', 'stage_gate'), resource_technical: pack('resource_statement', 'technical_plan', 'infrastructure'),
    market_offtake: pack('market_demand', 'pricing', 'offtake'), legal_esg: pack('title_permit', 'environment', 'social'), financial_valuation }
  assert.equal(validate('investment', workspace, packs).readiness, 'ready')
  assert.equal(validate('investment', workspace, { financial_valuation }).readiness, 'not_ready')
  financial_valuation.scenarios[0].metricIds = ['absent']
  assert.equal(validate('investment', workspace, packs).checks.at(-1).issues[0].code, 'scenario_metric_missing')
  financial_valuation.scenarios[0].assumptionIds = []
  assert.ok(validate('investment', workspace, packs).checks.at(-1).issues.some((item: any) => item.code === 'scenario_inputs_missing'))
})
