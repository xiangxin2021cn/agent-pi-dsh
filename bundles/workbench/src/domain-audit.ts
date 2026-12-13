import * as delivery from '../../../packages/business-core/src/delivery/index.ts'
import * as investment from '../../../packages/business-core/src/investment/index.ts'
import { businessContextForAgent } from '../../tender-host/src/business-activation.ts'
import { assertModuleEnabled } from '../../tender-host/src/modules.ts'
import { importDsh } from '../../tender-host/src/dsh.ts'

const { defineTool } = await importDsh<any>('packages/core/tools/lib/index.js')

const deliverySchemas = {
  contract_scope: delivery.DeliveryContractScopeDataSchema,
  programme_progress: delivery.DeliveryProgrammeProgressDataSchema,
  resource_procurement: delivery.DeliveryResourceProcurementDataSchema,
  cost_commercial: delivery.DeliveryCostCommercialDataSchema,
  cashflow: delivery.DeliveryCashflowDataSchema,
  risk_change: delivery.DeliveryRiskChangeDataSchema,
  reporting_audit: delivery.DeliveryReportingAuditDataSchema,
}

type Domain = 'delivery' | 'investment'
type DeliveryId = delivery.DeliveryCapabilityId
type InvestmentId = investment.InvestmentCapabilityId

function auditDeliveryPack(id: DeliveryId, workspace: unknown, packs: Partial<Record<DeliveryId, unknown>>) {
  const { contract_scope, programme_progress, resource_procurement, cost_commercial } = packs
  switch (id) {
    case 'contract_scope': return delivery.auditDeliveryContractScope(workspace, packs[id])
    case 'programme_progress': return delivery.auditDeliveryProgrammeProgress(workspace, contract_scope, packs[id])
    case 'resource_procurement': return delivery.auditDeliveryResourceProcurement(workspace, contract_scope, programme_progress, packs[id])
    case 'cost_commercial': return delivery.auditDeliveryCostCommercial(workspace, contract_scope, resource_procurement, packs[id])
    case 'cashflow': return delivery.auditDeliveryCashflow(workspace, programme_progress, cost_commercial, packs[id])
    case 'risk_change': return delivery.auditDeliveryRiskChange(workspace, contract_scope, packs[id])
    case 'reporting_audit': return delivery.auditDeliveryReportingAudit(workspace, packs, packs[id])
  }
}

export function auditWorkpapers(domain: Domain, projectId: string, args: { action: string, capability?: string, json?: string }) {
  const isDelivery = domain === 'delivery'
  const workspaceSchema = isDelivery ? delivery.DeliveryWorkspaceSchema : investment.InvestmentWorkspaceSchema
  const ids: string[] = isDelivery ? Object.keys(deliverySchemas) : investment.InvestmentCapabilityEnvelopeSchema.shape.capability.options
  const dependencies = (id: string, supplied: string[]) => isDelivery
    ? delivery.getDeliveryCapabilityDependencies(id as DeliveryId, supplied as DeliveryId[])
    : investment.getInvestmentCapabilityDependencies(id as InvestmentId)
  if (args.action === 'schema') {
    const id = args.capability || 'core'
    if (id !== 'core' && !ids.includes(id)) throw new Error('Unknown capability: ' + id)
    const schema = id === 'core' ? workspaceSchema : isDelivery ? deliverySchemas[id as DeliveryId] : investment.InvestmentCapabilityDataSchema
    return { projectId, capabilities: ids, dependencies: id === 'core' ? [] : dependencies(id, ids),
      location: id === 'core' ? 'workspace' : 'packs.' + id, schema: schema.toJSONSchema() }
  }
  if (args.action !== 'validate' || !args.json) throw new Error('Use schema or validate with json = {"workspace":{...},"packs":{...}}')
  const { workspace, packs = {} } = JSON.parse(args.json)
  if (workspace?.project?.id !== projectId) throw new Error('Workspace must match the current project: ' + projectId)
  if (!packs || typeof packs !== 'object' || Array.isArray(packs)) throw new Error('Expected a map of capability data.')
  const supplied = Object.keys(packs)
  const unknown = supplied.filter(id => !ids.includes(id))
  if (unknown.length) throw new Error('Unknown capabilities: ' + unknown.join(', '))
  const core = isDelivery ? delivery.auditDeliveryWorkspace(workspace) : investment.auditInvestmentWorkspace(workspace)
  const checks = supplied.map(id => {
    const missing = dependencies(id, supplied).filter(dep => dep !== 'core' && !supplied.includes(dep))
    if (id === 'reporting_audit' && supplied.length === 1) return { capability: id, readiness: 'not_ready', reason: 'Supply the operational packs covered by this close.' }
    if (missing.length) return { capability: id, readiness: 'not_ready', missing }
    return isDelivery ? auditDeliveryPack(id as DeliveryId, workspace, packs)
      : investment.auditInvestmentCapability(id as InvestmentId, workspace, packs[id])
  })
  const states = [core, ...checks].map(check => check.readiness)
  const readiness = states.includes('not_ready') ? 'not_ready' : states.includes('needs_review') ? 'needs_review' : 'ready'
  return { scope: 'Supplied data only. Source files, hashes and approval authority are not independently verified.', readiness, core, checks }
}

export function registerDomainAudit(ctx: any, domain: Domain) {
  ctx.tools.register(defineTool({
    name: domain + '_audit',
    description: 'Read-only checks on supplied ' + domain + ' workpapers for the bound project. No storage, source verification or approval. Read schema first.',
    parameters: {
      action: { type: 'string', required: true, description: 'schema | validate' },
      capability: { type: 'string', description: 'schema only: core (default) or one capability ID' },
      json: { type: 'string', description: 'validate: JSON string {"workspace":{...},"packs":{"capability_id":{...}}}. Include upstream packs. Omit packs to check core only.' },
    },
    output: { schema: { type: 'json' }, render: (_args: unknown, value: unknown) => [{ type: 'text', text: JSON.stringify(value) }] },
    execute(args: Parameters<typeof auditWorkpapers>[2], exec: any) {
      return ctx.workbench.run(() => {
        const binding = businessContextForAgent(exec.agent, ctx.get?.bind(ctx))
        if (binding?.project.module !== domain) throw new Error('Open a bound ' + domain + ' project first.')
        assertModuleEnabled(domain)
        return auditWorkpapers(domain, binding.project.projectId, args)
      })
    },
  }))
}
