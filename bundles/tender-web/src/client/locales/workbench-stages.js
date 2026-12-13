// Built-in workflow copy only. A customer's edited stage text remains untouched.
const stages = {
  'project-setup': ['项目资料登记', 'Upload and register tender files. Align PDF, Word and Excel with the knowledge-base parser into reviewable manuscripts; saving also updates the sidecar JSON. Continue once the sources are complete.'],
  'tender-document-analysis': ['招标文件解析', 'Analyze every file into one traceable tender analysis workpaper and extract the actual BOQ in full. Create specialist views from the workpaper only when needed.'],
  'bid-risk-decision': ['投标决策与重大风险', 'Use the analysis workpaper, BOQ reconciliation and outstanding gaps to assess critical risks and recommend whether to bid. The user decides whether to proceed to pricing.'],
  'pricing-basis-freeze': ['报价范围与基准确认', 'Record currency, taxes, wages, materials, equipment, productivity, risk allowances and gaps as a traceable pricing basis. The customer confirms it before detailed pricing.'],
  'boq-five-step-pricing': ['报价编制与资源核对', 'Price each BOQ section against this project’s conditions. Record gaps instead of inventing figures.'],
  'planning-and-submission': ['技术响应与履约方案', 'Use the confirmed basis and detailed pricing to prepare construction methods, schedule, resources, cash flow and technical response. This stage does not establish submission readiness.'],
  'submission-compliance-freeze': ['合规检查与最终提交冻结', 'Check eligibility, forms, signatures and seals, prices, technical proposal and submission media. Freeze the version only after customer approval.'],
  'delivery-setup': ['实施工作区建立', 'Align the data date and approved revisions. Map scope, work packages, schedule activities and cost codes.'],
  'delivery-controls': ['合同范围 / 进度 / 成本 / 风险', 'Trace critical paths, earned value, procurement dates, cost forecasts, cash shortfalls and corrective actions.'],
  'investment-setup': ['授权与工作区', 'Set the deal perimeter, valuation date and decision thresholds. Separate facts, assumptions and disqualifiers.'],
  'investment-diligence': ['尽调与决策包', 'Cross-check technical, market and title evidence. Compare cash flows, sensitivities, deal terms and unresolved risks.'],
}

const gateCopy = {
  'bid-risk-decision': {
    promptZh: ['请根据招标文件解析结果和重大风险，确认是否投标并进入报价范围与基准确认。', 'Review the analysis and critical risks, then decide whether to bid and proceed to pricing scope and assumptions.'],
    approveLabelZh: ['确认投标，继续', 'Confirm bid and continue'],
    rejectLabelZh: ['不投标，暂停', 'Do not bid; pause'],
  },
  'pricing-basis-freeze': {
    promptZh: ['请确认本次报价范围、依据和假设。无需报价时，注明原因后继续准备响应文件。', 'Confirm pricing scope, basis and assumptions. If pricing is out of scope, state why and continue with the response.'],
    approveLabelZh: ['确认范围，继续', 'Confirm scope and continue'],
  },
  'submission-compliance-freeze': {
    promptZh: ['请核对合规记录并确认是否冻结为最终提交版本。', 'Review the compliance record and confirm the final submission version.'],
    approveLabelZh: ['确认合规，冻结提交', 'Confirm compliance and freeze'],
  },
}

export function stageLabel(stage, locale) {
  if (!stage) return ''
  if (String(locale || '').startsWith('zh')) return stage.labelZh || stage.label || stage.id
  const builtIn = stages[stage.id]
  return builtIn && stage.labelZh === builtIn[0] ? (stage.label || stage.labelZh) : (stage.labelZh || stage.label || stage.id)
}

export function stageHint(stage, locale) {
  if (!stage) return ''
  if (String(locale || '').startsWith('zh')) return stage.hintZh || stage.prompt || ''
  const builtIn = stages[stage.id]
  return builtIn && stage.labelZh === builtIn[0] ? builtIn[1] : (stage.hintZh || stage.prompt || '')
}

export function stageGate(stage, field, locale) {
  const value = stage?.approvalGate?.[field] || ''
  if (String(locale || '').startsWith('zh')) return value
  const pair = gateCopy[stage?.id]?.[field]
  return pair && value === pair[0] && stage.labelZh === stages[stage.id]?.[0] ? pair[1] : value
}
