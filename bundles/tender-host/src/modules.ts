import { chinaTenderWorkflow } from '../../china-tender/src/workflow.ts'
import { currentWorkbench } from '../../../packages/business-projects/workbench-registry.ts'
import { createHash } from 'node:crypto'
import type { BusinessProjectRecord } from '../../../packages/business-projects/types.ts'
/**
 * Workbench module registry: built-in modules (tender/delivery/investment, defined in
 * workflows.ts) plus user-created domain modules stored as one JSON file per module.
 *
 * User module root resolution: AGENT_PI_MODULES_ROOT (tests/overrides) →
 * $DSH_HOME/workbench/modules (packaged desktop: userData, survives upgrades) →
 * ~/.agent-pi/workbench/modules.
 *
 * A user module file is `<id>.json` following ModuleFile below. Invalid files never
 * brick the workbench: they are skipped and surfaced as errors in list results and the
 * workbench API. Disabled modules cannot create projects or start new stage work.
 * Existing projects retain their captured workflow for inspection.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { CAPABILITY_FILE_NAMES, readJson, writeJson } from './fsutil.ts'
import { WORKFLOWS, type StageConsume, type WorkflowDefinition, type WorkflowStage } from './workflows.ts'

/** One JSON file under the user modules root. */
export interface ModuleFile {
  schemaVersion: 1
  id: string
  label?: string
  labelZh: string
  /** Icon name from the workbench icon set; unknown names fall back in the client. */
  icon?: string
  /** Deterministic professional controls inherited from a built-in domain. */
  controlProfile?: 'tender'
  setupStageId?: string
  bindingAreaByStage?: Record<string, 'analysis' | 'pricing' | 'planning'>
  kbPack?: {
    analysis?: string[]
    pricing?: string[]
    planning?: string[]
  }
  stages: Array<{
    id: string
    label?: string
    labelZh: string
    hintZh?: string
    prompt: string
    skillSlugs?: string[]
    consumes?: StageConsume[]
    reviewSkillSlugs?: string[]
    reviewPolicy?: 'all' | 'risk-based'
    approvalGate?: {
      promptZh: string
      approveLabelZh: string
      rejectLabelZh?: string
    }
    listsSources?: boolean
    summaryDeliverable?: { fileName: string; outlineZh: string[] }
  }>
}

export interface WorkbenchModuleInfo {
  id: string
  label: string
  labelZh: string
  icon: string
  builtin: boolean
  disabled: boolean
  stageCount: number
  /** User module JSON file; absent for built-ins. */
  sourcePath?: string
  revision?: string
  workflow: WorkflowDefinition
}

export interface ModuleLoadError {
  file: string
  error: string
}

const BUILTIN_ICONS: Record<string, string> = {
  tender: 'clipboardCheck',
  delivery: 'clipboardList',
  investment: 'landmark',
}

const MODULE_ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/
const STAGE_ID_PATTERN = /^[a-z][a-z0-9-]{1,63}$/
const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

export function modulesRoot(): string {
  const explicit = process.env.AGENT_PI_MODULES_ROOT
  if (explicit) return resolve(explicit)
  const dshHome = process.env.DSH_HOME
  if (dshHome) return resolve(dshHome, 'workbench', 'modules')
  return resolve(homedir(), '.agent-pi', 'workbench', 'modules')
}

function configPath(): string {
  return join(modulesRoot(), '..', 'modules-config.json')
}

interface ModulesConfig {
  schemaVersion: 1
  disabled: string[]
}

function loadConfig(): ModulesConfig {
  const raw = readJson<Partial<ModulesConfig>>(configPath(), { schemaVersion: 1, disabled: [] })
  return { schemaVersion: 1, disabled: Array.isArray(raw.disabled) ? raw.disabled.map(String) : [] }
}

function fail(message: string): never {
  throw new Error(message)
}

// Upgrade only the former seven-stage tender sequence. Keep saved projects and
// customer-edited labels, skills and deliverables intact on disk.
function upgradeTenderOrder(stages: ModuleFile['stages']): void {
  const canonical = WORKFLOWS.tender.stages
  const [setup, parse, decision, ...later] = canonical
  const previous = [setup, decision, parse, ...later]
  if (stages.length !== previous.length || stages.some((stage, i) => stage.id !== previous[i].id)) return
  const [, bid, analysis, pricing] = stages
  stages.splice(1, 2, analysis, bid)
  const key = (input: StageConsume) => input.kind === 'handoff' ? input.stageId : input.capability
  for (const stage of [analysis, bid, pricing]) {
    const defaults = canonical.find(row => row.id === stage.id)!
    const dependencies = new Map(defaults.consumes!.map(input => [key(input), { ...input }]))
    for (const input of stage.consumes ?? []) {
      if (input.kind === 'handoff' && stage === analysis && input.stageId === bid.id) continue
      if (input.kind === 'capability' || !dependencies.has(key(input))) dependencies.set(key(input), input)
    }
    stage.consumes = [...dependencies.values()]
  }
  if (bid.prompt.startsWith('先确认采购地与履约地、制度、行业、标的')) bid.prompt = decision.prompt
  if (bid.hintZh?.startsWith('先形成投标/不投标建议')) bid.hintZh = decision.hintZh
  if (!bid.approvalGate) bid.approvalGate = structuredClone(decision.approvalGate)
  else if (bid.approvalGate.promptZh.includes('进入招标分析')) bid.approvalGate.promptZh = decision.approvalGate!.promptZh
  if (pricing.prompt.startsWith('读取已验收分析成果和现有报价清单。')) pricing.prompt = canonical[3].prompt
}

function capturedWorkflow(snapshot: WorkflowDefinition): WorkflowDefinition {
  const workflow = structuredClone(snapshot)
  if (workflow.module === 'tender' || workflow.controlProfile === 'tender') {
    upgradeTenderOrder(workflow.stages)
    if (workflow.module === 'tender' && workflow.stages[2]?.id === 'bid-risk-decision') workflow.controlProfile = 'tender'
  }
  return workflow
}

function asStringArray(value: unknown, field: string): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail(`${field} 必须是字符串数组`)
  return value.map((item, index) => {
    if (typeof item !== 'string' || !SLUG_PATTERN.test(item)) {
      fail(`${field}[${index}] 不是合法 skill slug（小写字母数字与 . _ -）：${String(item)}`)
    }
    return item
  })
}

/**
 * Validate an untrusted module definition (tool JSON / user file / HTTP body).
 * @param value - parsed JSON of a candidate module file.
 * @returns the normalized ModuleFile.
 * @throws Error with a field-precise Chinese message on the first violation.
 */
export function validateModuleFile(value: unknown): ModuleFile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('模块定义必须是 JSON 对象')
  const raw = value as Record<string, unknown>
  if (raw.schemaVersion !== 1) fail('schemaVersion 必须是 1')
  const id = String(raw.id ?? '')
  if (!MODULE_ID_PATTERN.test(id)) fail(`模块 id "${id}" 不合法：小写字母开头，2-32 位小写字母/数字/连字符`)
  if (id === 'china-tender' || WORKFLOWS[id] || registeredWorkflows()[id]) fail(`模块 id "${id}" 是内置模块，不可覆盖；请换一个 id`)
  const labelZh = String(raw.labelZh ?? '').trim()
  if (!labelZh) fail('labelZh（模块中文名）不能为空')
  const label = raw.label === undefined ? undefined : String(raw.label).trim() || undefined
  const icon = raw.icon === undefined ? undefined : String(raw.icon).trim() || undefined
  const controlProfile = raw.controlProfile === undefined ? undefined : String(raw.controlProfile).trim()
  if (controlProfile !== undefined && controlProfile !== 'tender') {
    fail('controlProfile 目前只支持 tender')
  }
  if (!Array.isArray(raw.stages) || raw.stages.length === 0) fail('stages 至少需要一个阶段')
  if (raw.stages.length > 12) fail('stages 最多 12 个阶段')
  const seen = new Set<string>()
  const stages: ModuleFile['stages'] = raw.stages.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail(`stages[${index}] 必须是对象`)
    const stage = entry as Record<string, unknown>
    const stageId = String(stage.id ?? '')
    if (!STAGE_ID_PATTERN.test(stageId)) fail(`stages[${index}].id "${stageId}" 不合法（小写字母开头，小写字母/数字/连字符）`)
    if (seen.has(stageId)) fail(`阶段 id 重复：${stageId}`)
    seen.add(stageId)
    const stageLabelZh = String(stage.labelZh ?? '').trim()
    if (!stageLabelZh) fail(`stages[${index}].labelZh 不能为空`)
    const prompt = String(stage.prompt ?? '').trim()
    if (!prompt) fail(`stages[${index}].prompt（阶段要求）不能为空`)
    let summaryDeliverable: ModuleFile['stages'][number]['summaryDeliverable']
    if (stage.summaryDeliverable !== undefined) {
      if (!stage.summaryDeliverable || typeof stage.summaryDeliverable !== 'object' || Array.isArray(stage.summaryDeliverable)) {
        fail(`stages[${index}].summaryDeliverable 必须是对象`)
      }
      const summary = stage.summaryDeliverable as Record<string, unknown>
      const fileName = String(summary.fileName ?? '').trim()
      if (!fileName) fail(`stages[${index}].summaryDeliverable.fileName 不能为空`)
      if (!Array.isArray(summary.outlineZh) || summary.outlineZh.length === 0) {
        fail(`stages[${index}].summaryDeliverable.outlineZh 至少需要一条`)
      }
      summaryDeliverable = {
        fileName,
        outlineZh: summary.outlineZh.map((line, lineIndex) => {
          const text = String(line ?? '').trim()
          if (!text) fail(`stages[${index}].summaryDeliverable.outlineZh[${lineIndex}] 不能为空`)
          return text
        }),
      }
    }
    let reviewPolicy: ModuleFile['stages'][number]['reviewPolicy']
    if (stage.reviewPolicy !== undefined) {
      if (stage.reviewPolicy !== 'all' && stage.reviewPolicy !== 'risk-based') {
        fail(`stages[${index}].reviewPolicy 必须是 all | risk-based`)
      }
      reviewPolicy = stage.reviewPolicy
    }
    let consumes: StageConsume[] | undefined
    if (stage.consumes !== undefined) {
      if (!Array.isArray(stage.consumes)) fail(`stages[${index}].consumes 必须是数组`)
      consumes = stage.consumes.map((item, consumeIndex) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          fail(`stages[${index}].consumes[${consumeIndex}] 必须是对象`)
        }
        const consume = item as Record<string, unknown>
        const required = consume.required === undefined ? undefined : Boolean(consume.required)
        if (consume.kind === 'handoff') {
          const upstreamId = String(consume.stageId ?? '')
          if (!upstreamId || upstreamId === stageId || !seen.has(upstreamId)) {
            fail(`stages[${index}].consumes[${consumeIndex}].stageId 必须引用当前阶段之前的阶段`)
          }
          return required === undefined
            ? { kind: 'handoff', stageId: upstreamId }
            : { kind: 'handoff', stageId: upstreamId, required }
        }
        if (consume.kind === 'capability') {
          const capability = String(consume.capability ?? '')
          if (!Object.prototype.hasOwnProperty.call(CAPABILITY_FILE_NAMES, capability)) {
            fail(`stages[${index}].consumes[${consumeIndex}].capability 不受支持：${capability || '(空)'}`)
          }
          return required === undefined
            ? { kind: 'capability', capability: capability as keyof typeof CAPABILITY_FILE_NAMES }
            : { kind: 'capability', capability: capability as keyof typeof CAPABILITY_FILE_NAMES, required }
        }
        fail(`stages[${index}].consumes[${consumeIndex}].kind 必须是 handoff | capability`)
      })
    }
    let approvalGate: ModuleFile['stages'][number]['approvalGate']
    if (stage.approvalGate !== undefined) {
      if (!stage.approvalGate || typeof stage.approvalGate !== 'object' || Array.isArray(stage.approvalGate)) {
        fail(`stages[${index}].approvalGate 必须是对象`)
      }
      const gate = stage.approvalGate as Record<string, unknown>
      const promptZh = String(gate.promptZh ?? '').trim()
      const approveLabelZh = String(gate.approveLabelZh ?? '').trim()
      const rejectLabelZh = gate.rejectLabelZh === undefined ? undefined : String(gate.rejectLabelZh).trim() || undefined
      if (!promptZh) fail(`stages[${index}].approvalGate.promptZh 不能为空`)
      if (!approveLabelZh) fail(`stages[${index}].approvalGate.approveLabelZh 不能为空`)
      approvalGate = { promptZh, approveLabelZh, rejectLabelZh }
    }
    return {
      id: stageId,
      label: stage.label === undefined ? undefined : String(stage.label).trim() || undefined,
      labelZh: stageLabelZh,
      hintZh: stage.hintZh === undefined ? undefined : String(stage.hintZh).trim() || undefined,
      prompt,
      skillSlugs: asStringArray(stage.skillSlugs, `stages[${index}].skillSlugs`),
      consumes,
      reviewSkillSlugs: asStringArray(stage.reviewSkillSlugs, `stages[${index}].reviewSkillSlugs`),
      reviewPolicy,
      approvalGate,
      listsSources: stage.listsSources === undefined ? undefined : Boolean(stage.listsSources),
      summaryDeliverable,
    }
  })
  let setupStageId: string | undefined
  if (raw.setupStageId !== undefined) {
    setupStageId = String(raw.setupStageId)
    if (!seen.has(setupStageId)) fail(`setupStageId "${setupStageId}" 不在 stages 里`)
  }
  let bindingAreaByStage: ModuleFile['bindingAreaByStage']
  if (raw.bindingAreaByStage !== undefined) {
    if (!raw.bindingAreaByStage || typeof raw.bindingAreaByStage !== 'object' || Array.isArray(raw.bindingAreaByStage)) {
      fail('bindingAreaByStage 必须是 {阶段id: analysis|pricing|planning} 对象')
    }
    bindingAreaByStage = {}
    for (const [stageId, area] of Object.entries(raw.bindingAreaByStage as Record<string, unknown>)) {
      if (!seen.has(stageId)) fail(`bindingAreaByStage 引用了不存在的阶段 ${stageId}`)
      if (area !== 'analysis' && area !== 'pricing' && area !== 'planning') {
        fail(`bindingAreaByStage.${stageId} 必须是 analysis | pricing | planning`)
      }
      bindingAreaByStage[stageId] = area
    }
  }
  let kbPack: ModuleFile['kbPack']
  if (raw.kbPack !== undefined) {
    if (!raw.kbPack || typeof raw.kbPack !== 'object' || Array.isArray(raw.kbPack)) {
      fail('kbPack 必须是 { analysis|pricing|planning: slug[] } 对象')
    }
    kbPack = {}
    for (const area of ['analysis', 'pricing', 'planning'] as const) {
      const value = (raw.kbPack as Record<string, unknown>)[area]
      if (value === undefined) continue
      kbPack[area] = asStringArray(value, `kbPack.${area}`)
    }
  }
  if (controlProfile === 'tender') {
    upgradeTenderOrder(stages)
    const canonical = WORKFLOWS.tender.stages.map((stage) => stage.id)
    const actual = stages.map((stage) => stage.id)
    if (actual.length !== canonical.length || actual.some((stageId, index) => stageId !== canonical[index])) {
      fail(`controlProfile=tender 必须保留内置投标阶段 id 及顺序：${canonical.join(' -> ')}`)
    }
    if (setupStageId !== WORKFLOWS.tender.setupStageId) {
      fail(`controlProfile=tender 的 setupStageId 必须是 ${WORKFLOWS.tender.setupStageId}`)
    }
    if (!stages[2].approvalGate) fail('投标决策必须保留人工确认。')
  }
  return { schemaVersion: 1, id, label, labelZh, icon, controlProfile, setupStageId, bindingAreaByStage, kbPack, stages }
}

function toWorkflow(file: ModuleFile): WorkflowDefinition {
  const canonicalTender = file.controlProfile === 'tender' ? WORKFLOWS.tender : undefined
  const stages: WorkflowStage[] = file.stages.map((stage, index) => ({
    id: stage.id,
    label: stage.label ?? stage.labelZh,
    labelZh: stage.labelZh,
    hintZh: stage.hintZh ?? stage.prompt.slice(0, 60),
    prompt: stage.prompt,
    skillSlugs: stage.skillSlugs ?? [],
    consumes: stage.consumes
      ?? canonicalTender?.stages.find((item) => item.id === stage.id)?.consumes
      ?? (index === 0 ? [] : [{ kind: 'handoff' as const, stageId: file.stages[index - 1].id }]),
    reviewSkillSlugs: stage.reviewSkillSlugs && stage.reviewSkillSlugs.length > 0 ? stage.reviewSkillSlugs : undefined,
    reviewPolicy: stage.reviewPolicy,
    approvalGate: stage.approvalGate,
    listsSources: stage.listsSources,
    summaryDeliverable: stage.summaryDeliverable,
  }))
  return {
    id: `${file.id}-main`,
    module: file.id,
    controlProfile: file.controlProfile,
    label: file.label ?? file.labelZh,
    labelZh: file.labelZh,
    setupStageId: file.setupStageId,
    bindingAreaByStage: file.bindingAreaByStage,
    kbPack: file.kbPack,
    stages,
  }
}

function userModulePath(id: string): string {
  if (!MODULE_ID_PATTERN.test(id)) fail('Invalid module id')
  return join(modulesRoot(), `${id}.json`)
}

function loadUserModules(): { files: Array<{ path: string; file: ModuleFile }>; errors: ModuleLoadError[] } {
  const root = modulesRoot()
  const files: Array<{ path: string; file: ModuleFile }> = []
  const errors: ModuleLoadError[] = []
  if (!existsSync(root)) return { files, errors }
  let names: string[]
  try {
    names = readdirSync(root).filter((name) => name.toLocaleLowerCase().endsWith('.json'))
  } catch {
    return { files, errors }
  }
  for (const name of names.sort()) {
    const path = join(root, name)
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
      const file = validateModuleFile(parsed)
      if (`${file.id}.json` !== name) fail(`文件名 ${name} 与模块 id ${file.id} 不一致（应为 ${file.id}.json）`)
      if (files.some((existing) => existing.file.id === file.id)) fail(`模块 id ${file.id} 重复`)
      files.push({ path, file })
    } catch (error) {
      errors.push({ file: path, error: error instanceof Error ? error.message : String(error) })
    }
  }
  return { files, errors }
}

/**
 * List every workbench module (built-in + user) with load errors from broken user files.
 * @param options.includeDisabled - include disabled modules (management UI); default false.
 */
export function listWorkbenchModules(options: { includeDisabled?: boolean } = {}): {
  modules: WorkbenchModuleInfo[]
  errors: ModuleLoadError[]
} {
  const disabled = new Set(loadConfig().disabled)
  const { files, errors } = loadUserModules()
  const modules: WorkbenchModuleInfo[] = []
  for (const [id, workflow] of Object.entries(registeredWorkflows())) {
    modules.push({
      id,
      label: workflow.label,
      labelZh: workflow.labelZh,
      icon: BUILTIN_ICONS[id] ?? 'clipboardCheck',
      builtin: true,
      disabled: disabled.has(id),
      stageCount: workflow.stages.length,
      workflow,
    })
  }
  for (const { path, file } of files) {
    const workflow = toWorkflow(file)
    modules.push({
      id: file.id,
      label: workflow.label,
      labelZh: workflow.labelZh,
      icon: file.icon ?? 'clipboardCheck',
      builtin: false,
      disabled: disabled.has(file.id),
      stageCount: workflow.stages.length,
      sourcePath: path,
      revision: moduleRevision(path),
      workflow,
    })
  }
  const visible = options.includeDisabled ? modules : modules.filter((module) => !module.disabled)
  return { modules: visible, errors }
}

/**
 * Resolve the workflow for a module id. Built-ins resolve from code; user modules from
 * their JSON file. Project snapshots remain readable after a module is disabled.
 * @throws Error naming the module when it does not exist (or its file is invalid).
 */
export function workflowFor(input: string | BusinessProjectRecord): WorkflowDefinition {
  const module = typeof input === 'string' ? input : input.module
  if (typeof input !== 'string') {
    if (input.workflowSnapshot) return capturedWorkflow(input.workflowSnapshot)
    // Legacy projects did not store snapshots. Retained definitions let them keep
    // the workflow that existed at creation, even after the user edits/deletes it.
    const history = readModuleHistory(module)
    const revision = history.filter((item) => !item.from || item.from <= input.createdAt).at(-1)
    if (revision) return capturedWorkflow(revision.workflow)
    // Pre-snapshot built-in projects must remain readable after their provider
    // is uninstalled. Execution still goes through assertModuleEnabled.
    if (module === 'china-tender') return structuredClone(chinaTenderWorkflow)
    if (WORKFLOWS[module]) return structuredClone(WORKFLOWS[module])
  }
  const builtin = registeredWorkflows()[module]
  if (builtin) return builtin
  const path = userModulePath(module)
  if (existsSync(path)) {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
    return toWorkflow(validateModuleFile(parsed))
  }
  throw new Error(`Unknown module ${module}（既不是内置模块，也没有 ${path}）`)
}

/** True for the built-in tender workflow and user modules copied from it. */
export function usesTenderControlProfile(module: string | BusinessProjectRecord): boolean {
  return workflowFor(module).controlProfile === 'tender'
}

/** UI visibility is not authorization: enforce availability at execution entry points. */
export function assertModuleEnabled(id: string): void {
  if (id === 'china-tender') id = 'tender'
  const module = listWorkbenchModules().modules.find((item) => item.id === id)
  if (!module) {
    throw new Error(`Workbench module is disabled or unavailable: ${id}`)
  }
  if (module.workflow.controlProfile === 'tender' && currentWorkbench() && !registeredWorkflows().tender) {
    throw new Error('This workflow requires the tender domain plugin to be enabled')
  }
}

export function workflowForCreation(id: string): WorkflowDefinition {
  if (id === 'china-tender') throw new Error('中国招投标已合并到通用投标，请使用 tender 创建项目。')
  assertModuleEnabled(id)
  return workflowFor(id)
}

/**
 * Create or replace a user module definition file after validation.
 * @param value - untrusted module JSON (tool args / HTTP body).
 * @returns the stored module info.
 */
export function saveUserModule(value: unknown, options: { createOnly?: boolean; expectedRevision?: string } = {}): WorkbenchModuleInfo {
  const file = validateModuleFile(value)
  const path = userModulePath(file.id)
  if (options.createOnly && existsSync(path)) fail('Module already exists; choose another id')
  if (options.expectedRevision !== undefined && options.expectedRevision !== moduleRevision(path)) {
    fail('Module changed since you opened it. Reload before saving.')
  }
  const workflow = toWorkflow(file)
  retainModuleHistory(file.id, workflow)
  writeJson(path, file)
  return {
    id: file.id,
    label: workflow.label,
    labelZh: workflow.labelZh,
    icon: file.icon ?? 'clipboardCheck',
    builtin: false,
    disabled: loadConfig().disabled.includes(file.id),
    stageCount: workflow.stages.length,
    sourcePath: path,
    revision: moduleRevision(path),
    workflow,
  }
}

/** Snapshot a live workflow into a user-module JSON document. */
export function workflowToModuleFile(
  workflow: WorkflowDefinition,
  id: string,
  labelZh?: string,
  icon?: string,
): ModuleFile {
  return {
    schemaVersion: 1,
    id,
    label: workflow.label,
    labelZh: (labelZh ?? workflow.labelZh).trim(),
    icon: icon || BUILTIN_ICONS[workflow.module],
    controlProfile: workflow.controlProfile,
    setupStageId: workflow.setupStageId,
    bindingAreaByStage: workflow.bindingAreaByStage,
    kbPack: workflow.kbPack,
    stages: workflow.stages.map((stage) => ({
      id: stage.id,
      label: stage.label,
      labelZh: stage.labelZh,
      hintZh: stage.hintZh,
      prompt: stage.prompt,
      skillSlugs: stage.skillSlugs,
      consumes: stage.consumes,
      reviewSkillSlugs: stage.reviewSkillSlugs,
      reviewPolicy: stage.reviewPolicy,
      approvalGate: stage.approvalGate,
      listsSources: stage.listsSources,
      summaryDeliverable: stage.summaryDeliverable,
    })),
  }
}

function takenModuleIds(): Set<string> {
  return new Set([
    ...Object.keys(registeredWorkflows()),
    ...loadUserModules().files.map((item) => item.file.id),
  ])
}

/** Next free `<source>-copy` / `<source>-copy-n` that fits the module id rule. */
export function suggestCopyModuleId(sourceId: string): string {
  const taken = takenModuleIds()
  const root = sourceId.slice(0, 24)
  const candidates = [`${root}-copy`, ...Array.from({ length: 30 }, (_, index) => `${root}-copy-${index + 2}`)]
  const found = candidates.find((id) => MODULE_ID_PATTERN.test(id) && !taken.has(id))
  if (!found) fail(`无法为 ${sourceId} 分配副本 id`)
  return found
}

/**
 * Clone a built-in or user module into a new user-module file. Built-ins stay
 * untouched. The copy is live immediately (same as saveUserModule).
 */
export function copyWorkbenchModule(
  sourceId: string,
  dest: { id?: string; labelZh?: string } = {},
): WorkbenchModuleInfo {
  const source = listWorkbenchModules({ includeDisabled: true }).modules.find((item) => item.id === sourceId)
  if (!source) fail(`未知模块 ${sourceId}`)
  const id = String(dest.id ?? '').trim() || suggestCopyModuleId(sourceId)
  if (takenModuleIds().has(id)) fail(`模块 id "${id}" 已存在`)
  const labelZh = String(dest.labelZh ?? '').trim() || `${source.labelZh}（副本）`
  const file = workflowToModuleFile(source.workflow, id, labelZh, source.icon)
  return saveUserModule(file)
}

/**
 * Delete a user module file. Built-ins cannot be removed (disable them instead).
 * Project snapshots and retained legacy definitions survive removal.
 */
export function removeUserModule(id: string): { removed: boolean; id: string; sourcePath: string } {
  if (WORKFLOWS[id]) fail(`内置模块 ${id} 不可删除；如不需要可禁用。`)
  const path = userModulePath(id)
  if (!existsSync(path)) return { removed: false, id, sourcePath: path }
  retainModuleHistory(id)
  rmSync(path)
  return { removed: true, id, sourcePath: path }
}

/**
 * User-level DSH skill root ($DSH_HOME/skills). Skills written here hot-load through
 * skill-filesystem's user-dsh row and survive app upgrades, unlike the bundled skill dir.
 * AGENT_PI_SKILLS_ROOT overrides for tests.
 */
export function userSkillsRoot(): string {
  const explicit = process.env.AGENT_PI_SKILLS_ROOT
  if (explicit) return resolve(explicit)
  const dshHome = process.env.DSH_HOME
  if (dshHome) return resolve(dshHome, 'skills')
  return resolve(homedir(), '.dsh', 'skills')
}

const SKILL_SLUG_PATTERN = /^[a-z][a-z0-9-]{1,63}$/

/**
 * Persist a domain method skill to the user skill root as `<slug>/SKILL.md`.
 * Validates the slug and the YAML frontmatter (name matching the slug + description)
 * so the file is guaranteed to load; DSH picks it up without restart.
 * @param slugRaw - kebab-case skill slug (directory name and frontmatter name).
 * @param markdownRaw - full SKILL.md content including frontmatter.
 * @returns stored path and whether the file was newly created.
 */
export function validateUserSkill(slugRaw: unknown, markdownRaw: unknown): {slug: string; markdown: string} {
  const slug = String(slugRaw ?? '').trim()
  if (!SKILL_SLUG_PATTERN.test(slug)) fail(`skill slug 非法：${slug || '(空)'}（需小写字母开头的 kebab-case，2-64 字符）`)
  const markdown = String(markdownRaw ?? '').replace(/\r\n/g, '\n')
  const trimmed = markdown.trimStart()
  if (!trimmed.startsWith('---\n')) fail('SKILL.md 必须以 YAML frontmatter 开头（--- name / description ---）')
  const end = trimmed.indexOf('\n---', 4)
  if (end < 0) fail('frontmatter 未闭合：缺少结束的 ---')
  const frontmatter = trimmed.slice(4, end)
  const nameMatch = frontmatter.match(/^name:\s*(\S+)\s*$/m)
  if (!nameMatch) fail('frontmatter 缺少 name 字段')
  if (nameMatch[1] !== slug) fail(`frontmatter name (${nameMatch[1]}) 必须与 slug (${slug}) 一致`)
  if (!/^description:\s*\S/m.test(frontmatter)) fail('frontmatter 缺少 description 字段（一句话说明何时使用）')
  if (!trimmed.slice(end + 4).trim()) fail('SKILL.md 正文为空：frontmatter 之后需要方法内容')
  return {slug,markdown:markdown.endsWith('\n') ? markdown : `${markdown}\n`}
}
export function saveUserSkill(slugRaw: unknown, markdownRaw: unknown): { slug: string; path: string; created: boolean } {
  const {slug,markdown} = validateUserSkill(slugRaw,markdownRaw)
  const dir = join(userSkillsRoot(), slug)
  const path = join(dir, 'SKILL.md')
  const created = !existsSync(path)
  mkdirSync(dir, { recursive: true })
  writeFileSync(path, markdown.endsWith('\n') ? markdown : `${markdown}\n`, 'utf8')
  return { slug, path, created }
}

export interface UserSkillListItem {
  slug: string
  name: string
  description: string
  path: string
  updatedAt: string
  validationStatus: 'validated' | 'legacy_unvalidated'
  versionId?: string
}

function skillFrontmatterField(markdown: string, field: string): string {
  const trimmed = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimStart()
  if (!trimmed.startsWith('---\n')) return ''
  const end = trimmed.indexOf('\n---', 4)
  if (end < 0) return ''
  const block = trimmed.slice(4, end)
  const match = block.match(new RegExp(`^${field}:\\s*(.+?)\\s*$`, 'm'))
  return match ? String(match[1] || '').trim() : ''
}

/** User-authored skills under $DSH_HOME/skills. Bundled product skills are not listed. */
export function listUserSkills(): UserSkillListItem[] {
  const root = userSkillsRoot()
  if (!existsSync(root)) return []
  const out: UserSkillListItem[] = []
  for (const slug of readdirSync(root)) {
    if (!SKILL_SLUG_PATTERN.test(slug)) continue
    const path = join(root, slug, 'SKILL.md')
    if (!existsSync(path)) continue
    let markdown = ''
    try {
      markdown = readFileSync(path, 'utf8')
    } catch {
      continue
    }
    const name = skillFrontmatterField(markdown, 'name') || slug
    const description = skillFrontmatterField(markdown, 'description')
    let updatedAt = ''
    try {
      updatedAt = statSync(path).mtime.toISOString()
    } catch {
      updatedAt = ''
    }
    const lifecycle = readJson<{currentVersionId?:string;versions?:Array<{versionId:string;status:string;markdownHash:string}>}>(join(root,'.lifecycle',slug,'ledger.json'),{})
    const version = lifecycle.versions?.find(row=>row.versionId===lifecycle.currentVersionId&&row.markdownHash===createHash('sha256').update(markdown).digest('hex'))
    out.push({ slug, name, description, path, updatedAt, validationStatus:version?.status==='published'?'validated':'legacy_unvalidated',versionId:version?.versionId })
  }
  return out.sort((a, b) => a.slug.localeCompare(b.slug))
}

export function readUserSkill(slugRaw: string): { slug: string; markdown: string } {
  const slug = String(slugRaw || '').trim()
  if (!SKILL_SLUG_PATTERN.test(slug)) throw new Error(`未找到技能 ${slug || '(空)'}`)
  const path = join(userSkillsRoot(), slug, 'SKILL.md')
  if (!existsSync(path)) throw new Error(`未找到技能 ${slug}`)
  return { slug, markdown: readFileSync(path, 'utf8') }
}

/**
 * Enable or disable new execution. Existing project snapshots remain readable.
 */
export function setModuleDisabled(id: string, disabledFlag: boolean): { id: string; disabled: boolean } {
  const known = Boolean(registeredWorkflows()[id]) || existsSync(userModulePath(id))
  if (!known) fail(`未知模块 ${id}`)
  const config = loadConfig()
  const set = new Set(config.disabled)
  if (disabledFlag) set.add(id)
  else set.delete(id)
  writeJson(configPath(), { schemaVersion: 1, disabled: [...set].sort() })
  return { id, disabled: disabledFlag }
}

interface WorkflowRevision { from: string | null; workflow: WorkflowDefinition }
function historyPath(id: string): string {
  userModulePath(id) // Validate before constructing a path from API input.
  return join(modulesRoot(), '.history', id + '.json')
}
function readModuleHistory(id: string): WorkflowRevision[] {
  return readJson<WorkflowRevision[]>(historyPath(id), [])
}
function moduleRevision(path: string): string {
  return existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : ''
}
function retainModuleHistory(id: string, next?: WorkflowDefinition): void {
  const history = readModuleHistory(id)
  const path = userModulePath(id)
  if (!history.length && existsSync(path)) history.push({ from: null, workflow: workflowFor(id) })
  if (next) history.push({ from: new Date().toISOString(), workflow: next })
  if (history.length) writeJson(historyPath(id), history)
}

function registeredWorkflows(): Record<string, WorkflowDefinition> {
  const runtime = currentWorkbench()
  return runtime ? Object.fromEntries(runtime.list().map((item) => [item.workflow.module, item.workflow])) : WORKFLOWS
}
