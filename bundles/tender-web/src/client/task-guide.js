import { localizeCapability } from './capability-labels.js'
import { createEngineeringPanel } from './engineering-panel.js'
import { createTaskStageControls, renderTaskFindings, sourceReference, taskOverviewModel, visibleTaskFindings } from './professional-task-summary.js'
import { renderTenderResponseCoverage } from './tender-response-panel.js'
import { createTaskInteraction, taskInteractionCss } from './task-interaction.js'
import { createTaskCorrections } from './task-corrections.js'

export const taskGuideCss = taskInteractionCss + `
.ap-task-guide{position:relative;width:100%;height:100%;min-height:0;min-width:0;box-sizing:border-box;padding-bottom:var(--dsh-composer-height,180px);background:var(--bg-primary,#fff);color:var(--text-primary,#273240);display:flex;flex-direction:column;font-size:14px}
.ap-task-guide header,.ap-task-guide footer{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:16px 24px;border-bottom:1px solid var(--border,#d5dae1)}
.ap-task-guide header h2{margin:0;font-size:18px}.ap-task-guide nav{display:flex;gap:6px;padding:12px 24px;flex-wrap:wrap}.ap-task-guide button{font:inherit;border:1px solid var(--border,#d5dae1);border-radius:6px;background:var(--bg-secondary,#f4f6f8);color:inherit;padding:7px 12px;cursor:pointer}.ap-task-guide button[aria-selected=true]{background:var(--accent,#285c7b);color:#fff}.ap-task-guide button:disabled{opacity:.5;cursor:default}
.ap-task-guide main{padding:8px 24px 24px;overflow:auto;flex:1}.ap-task-guide label{display:flex;flex-direction:column;gap:6px;margin:12px 0}.ap-task-guide input,.ap-task-guide textarea,.ap-task-guide select{font:inherit;border:1px solid var(--border,#d5dae1);border-radius:6px;padding:9px;background:var(--bg-secondary,#fafbfc);color:inherit;width:100%;box-sizing:border-box}.ap-task-guide textarea{min-height:75px;resize:vertical}.ap-task-guide p{line-height:1.6}.ap-task-guide article{border:1px solid var(--border,#d5dae1);border-radius:8px;padding:12px 16px;margin:12px 0}.ap-task-guide article h3{font-size:15px;margin:0 0 8px}.ap-task-guide article p{margin:6px 0;overflow-wrap:anywhere}.ap-task-guide .ap-guide-muted{color:var(--text-secondary,#687280);font-size:12px}.ap-task-guide .ap-guide-error{color:#b74434}.ap-task-guide footer{border-top:1px solid var(--border,#d5dae1);border-bottom:0}.ap-task-guide pre{white-space:pre-wrap;overflow-wrap:anywhere}.ap-guide-progress{display:flex;gap:8px 20px;flex-wrap:wrap}.ap-guide-objective{font-size:18px;line-height:1.6}
.ap-task-guide summary{cursor:pointer;padding:7px 4px}.ap-task-guide nav details button{margin:3px}.ap-task-guide h4{margin:10px 0 4px}.ap-guide-decision{margin:8px 0;padding-inline-start:12px;border-inline-start:3px solid var(--accent,#285c7b)}
.ap-task-correction-group blockquote{margin:8px 0;padding-inline-start:12px;border-inline-start:2px solid var(--border,#d5dae1);white-space:pre-wrap;overflow-wrap:anywhere}.ap-task-correction-links,.ap-correction-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:6px 0}.ap-correction-document{position:relative;max-height:46vh;overflow:auto;padding:10px 16px;border:1px solid var(--border,#d5dae1);border-radius:6px}.ap-correction-document p{white-space:pre-wrap}.ap-correction-document [aria-current]{border-inline-start:4px solid var(--accent,#285c7b);padding-inline-start:8px;background:var(--bg-secondary,#f1f5fa)}.ap-correction-sheet{width:100%;height:48vh;min-height:220px;border:1px solid var(--border,#d5dae1);box-sizing:border-box}
@media(max-width:600px){.ap-task-guide header,.ap-task-guide footer{padding:12px 16px}.ap-task-guide main{padding:4px 16px 20px}.ap-task-guide nav{padding:10px 16px}.ap-task-guide footer{flex-wrap:wrap}}
`

const labels = {
  zh: { title:'本次任务', close:'返回对话', overview:'任务概览', goal:'修正目标', basis:'项目依据', plan:'执行计划', capabilities:'可用能力', delivery:'交付检查', objective:'本次要完成什么', scope:'工作范围与边界', audience:'成果给谁使用', formats:'输出格式（逗号分隔）', language:'交付语言', deadline:'期限', profession:'专业方向', country:'项目国家/地区', location:'项目地点', employer:'业主/委托方', procurement:'采购体系', funding:'资金来源', contract:'合同及版本', measurement:'计量计价依据', standards:'已登记规范', webDiligence:'公共网络尽调', save:'保存修正', saving:'正在保存…', refresh:'读取最新状态', saved:'已保存，后续执行将采用本次需求。', waiting:'尚未登记执行计划。明确任务后，智能体会评估能力并按依赖推进。', noTask:'此对话尚未就绪，请先开始对话。', missing:'待补足', ready:'已通过登记的交付检查', review:'仍有待复核事项', accepted:'客户已验收', accept:'确认验收全部成果', signature:'确认此文件已签署/授权', signatures:'待签署/授权', source:'来源覆盖', evidence:'证据状态', unanswered:'待明确的问题', empty:'尚未登记', reminder:'通过主对话理解目标、补充资料和调整方向；这里持续记录共同理解、执行发现与交付检查。' },
  en: { title:'Current task', close:'Return to conversation', overview:'Task overview', goal:'Correct goal', basis:'Project basis', plan:'Execution plan', capabilities:'Capabilities', delivery:'Delivery checks', objective:'What should this task accomplish?', scope:'Scope and boundaries', audience:'Audience', formats:'Output formats (comma separated)', language:'Delivery language', deadline:'Deadline', profession:'Professional field', country:'Project country/region', location:'Project location', employer:'Employer/client', procurement:'Procurement system', funding:'Funding source', contract:'Contract and version', measurement:'Measurement and pricing basis', standards:'Registered standards', webDiligence:'Public web diligence', save:'Save corrections', saving:'Saving…', refresh:'Read latest state', saved:'Saved. Subsequent execution will use this brief.', waiting:'No execution plan yet. Once the brief is clear, the agent will assess capabilities and follow dependencies.', noTask:'This conversation is not ready. Start a conversation first.', missing:'Gaps to resolve', ready:'Registered delivery checks passed', review:'Review items remain', accepted:'Customer accepted', accept:'Accept all deliverables', signature:'Confirm this file is signed/authorized', signatures:'Signature/authorization pending', source:'Source coverage', evidence:'Evidence status', unanswered:'Open questions', empty:'Not registered', reminder:'Use the main conversation to explain your goal, provide materials and adjust direction. This view records shared understanding, findings and delivery checks.' },
}
const professions = ['general','tender','drawing','quantity','method','research','report','spreadsheet']
const professionZh = ['通用企业任务','投标','施工图读图','工程量计算','施工方案','调研','汇报','表格']

export function briefFromForm(brief, key, value) {
  return { ...brief, [key]: key === 'formats' ? value.split(/[,，]/).map(row => row.trim()).filter(Boolean) : value }
}

function briefField(brief,key) {
  return key.startsWith('basis.') ? brief.basis?.[key.slice(6)] : brief[key]
}

/** Merge field drafts with the latest task without overwriting unrelated updates. */
export function mergeTaskBriefEdits(task, edits, allowConflicts = false) {
  const brief = {...task.brief,basis:{...task.brief.basis}}
  const conflicts = []
  for (const [key,edit] of Object.entries(edits)) {
    if (key.startsWith('question.')) continue
    if (JSON.stringify(briefField(task.brief,key)) !== JSON.stringify(edit.baseValue)) conflicts.push(key)
    if (key.startsWith('basis.')) brief.basis[key.slice(6)] = edit.value
    else brief[key] = edit.value
  }
  return {brief:conflicts.length && !allowConflicts ? null : brief,conflicts}
}

function renderTaskExecution(h, execution, locale) {
  if (!execution) return null
  const zh = String(locale || 'zh').startsWith('zh')
  const phases = zh
    ? {inactive:'尚未启用自动接续',ready:'等待宿主派发',waiting:'执行或回执处理中',paused:'自动接续已暂停',needs_review:'需要核对',blocked:'续派已阻止',done:'当前阶段执行结束'}
    : {inactive:'Automatic continuation not active',ready:'Awaiting host dispatch',waiting:'Execution or receipts in progress',paused:'Automatic continuation paused',needs_review:'Reconciliation required',blocked:'Continuation blocked',done:'Current stage execution ended'}
  const attempts = zh
    ? {prepared:'已准备',dispatching:'正在确认派发',dispatched:'已派发，待结算',settled:'已结算',stale:'输入已变更'}
    : {prepared:'Prepared',dispatching:'Confirming dispatch',dispatched:'Dispatched; settlement pending',settled:'Settled',stale:'Inputs changed'}
  const known = value => Number.isFinite(value) && value >= 0
  const count = value => known(value) ? value : (zh ? '待核对' : 'Unconfirmed')
  const budget = (label, key, minutes = false) => {
    const used = execution.usage?.[key === 'maxRounds' ? 'rounds' : key === 'maxTokens' ? 'tokens' : 'elapsedMs']
    const limit = execution.limits?.[key]
    const format = value => minutes && known(value) ? Math.round(value / 600) / 100 : count(value)
    const uncertain = key === 'maxTokens' && execution.usage?.unknownTokens
    return h('p',{key},label+(zh ? '：' : ': ')+(uncertain ? (zh ? '待核对（已知 ' : 'Unconfirmed (known ')+count(used)+(zh ? '）' : ')') : format(used))+' / '+format(limit),
      !uncertain && known(used) && known(limit) ? (zh ? '，剩余 ' : '; remaining ')+format(Math.max(0,limit-used)) : '')
  }
  return h('article',{'data-task-execution':execution.phase},h('h3',null,zh ? '长任务接力' : 'Long-task continuation'),
    h('p',{role:'status'},phases[execution.phase] || execution.phase),
    execution.reason && h('p',null,execution.reason),
    execution.rootSessionId && h('p',null,(zh ? '原主会话：' : 'Original main session: '),h('code',null,execution.rootSessionId)),
    execution.stageId && h('p',null,(zh ? '当前阶段：' : 'Current stage: ')+execution.stageId),
    execution.attempt && h('p',null,(zh ? '当前尝试：' : 'Current attempt: '),h('code',null,execution.attempt.id),' · ',attempts[execution.attempt.status] || execution.attempt.status),
    execution.context && h('p',{className:'ap-guide-muted',title:execution.context.fingerprint},(zh ? '本轮依据：知识库 ' : 'Basis for this attempt: knowledge bases ')+count(execution.context.knowledgeCount)+(zh ? ' · 主范本 ' : ' · primary templates ')+count(execution.context.templateCount)+(zh ? ' · 技能 ' : ' · skills ')+count(execution.context.skillCount)),
    execution.usage && h('div',null,
      h('p',{className:'ap-guide-muted'},zh ? '以下轮次、token、累计执行时间及剩余额度仅为 DSH 已知用量，不代表包含外部 CLI 的完整总量。' : 'Rounds, tokens, execution time and remaining allowances below cover only usage known to DSH, not a complete total including external CLIs.'),
      budget(zh ? 'DSH 已知父子模型轮次' : 'DSH known parent and child model rounds','maxRounds'),
      budget(zh ? 'DSH 已知父子 token' : 'DSH known parent and child tokens','maxTokens'),
      budget(zh ? 'DSH 已知累计执行分钟' : 'DSH known cumulative execution minutes','maxElapsedMs',true),
      h('p',null,(zh ? '连续无实际进展：' : 'Consecutive attempts without actual progress: ')+count(execution.noProgress)+' / '+count(execution.limits?.maxNoProgress))),
    execution.external && h('div',{'data-task-external':'unreported'},
      h('p',null,(zh ? '外部 CLI：待结算 ' : 'External CLI: unsettled ')+count(execution.external.pendingCount)+(zh ? ' · 待复核 ' : ' · needs review ')+count(execution.external.needsReviewCount)+(zh ? ' · 失败 ' : ' · failed ')+count(execution.external.failedCount)),
      h('p',{className:'ap-guide-muted'},zh ? '外部 CLI token 未报告；其执行结果仍须核对，不据此判断任务已完成。' : 'External CLI tokens are unreported. Its results still require review and do not establish task completion.')),
    execution.pendingToolCount > 0 && h('p',null,(zh ? '待核对工具回执：' : 'Tool receipts to reconcile: ')+execution.pendingToolCount),
    execution.unsettledChildCount > 0 && h('p',null,(zh ? '未结算子任务：' : 'Unsettled child tasks: ')+execution.unsettledChildCount),
    execution.phase === 'paused' && h('p',{className:'ap-guide-muted'},zh ? '自动接续保持暂停；当前执行是否已停止，以主对话的实际执行状态为准。' : 'Automatic continuation remains paused. Use the actual execution state in the main conversation to confirm whether the current turn has stopped.'),
    h('p',{className:'ap-guide-muted'},zh ? '执行结束或收到成果不代表阶段批准或客户验收；仍以实际成果检查为准。' : 'Execution ending or a received artifact does not establish stage approval or customer acceptance. Actual artifact checks remain authoritative.'),
  )
}

export function createTaskGuide({ React, api, cwd, language, subscribe, onOpenSource, onOpenWorkbench, onOpenQuestion, onOpenDeliverable, onTask, onUserAction }) {
  const h = React.createElement
  const EngineeringPanel = createEngineeringPanel({ React, api, language,
    onOpenFile: (path, cwd) => window.dispatchEvent(new CustomEvent('agent-pi-open-file', { detail: { cwd, path } })),
  })
  const StageControls=createTaskStageControls({React,api,cwd,language,onOpenWorkbench,onUserAction})
  const Interaction=createTaskInteraction({React,api,cwd,language,onUserAction})
  const Corrections=createTaskCorrections({React,api,cwd,onOpenDeliverable})
  return function TaskGuide({ sessionId, onClose, binding, pendingQuestion }) {
    const open = true
    const [tab,setTab] = React.useState('overview')
    const [result,setResult] = React.useState(null), [draft,setDraft] = React.useState(null)
    const fieldEdits = React.useRef({})
    const taskRevision = React.useRef(-1)
    const displayedSession = React.useRef(sessionId)
    displayedSession.current = sessionId
    const [conflicts,setConflicts] = React.useState([])
    const [dirty,setDirty] = React.useState(false), [busy,setBusy] = React.useState(false), [message,setMessage] = React.useState(''), [error,setError] = React.useState('')
    const text = labels[language()?.startsWith('zh') ? 'zh' : 'en']
    const openSource = onOpenSource ? (evidence)=>onOpenSource(evidence,sessionId) : undefined
    const displayState = value => (text === labels.zh
      ? {available:'可用',conditional:'需核实适用条件',unavailable:'当前不可用',not_applicable:'不适用于本次任务',pending:'待处理',working:'进行中',blocked:'需补足条件',needs_review:'待复核',running:'进行中',done:'已完成',stale:'条件已变更，待复核',verified:'已核验',unverified:'待核实',conflict:'有冲突',parsed:'已抽取',reviewed:'已复核',missing:'缺失',unreadable:'不可读',draft:'草稿',ready:'待客户验收',accepted:'已验收',signed:'已签署',not_required:'无需签署',passed:'通过',failed:'未通过',review:'需复核'}
      : {available:'Available',conditional:'Check applicability',unavailable:'Unavailable',not_applicable:'Not applicable to this task',pending:'Pending',working:'In progress',blocked:'Missing conditions',needs_review:'Review required',running:'In progress',done:'Completed',stale:'Changed conditions; review required',verified:'Verified',unverified:'Unverified',conflict:'Conflict',parsed:'Extracted',reviewed:'Reviewed',missing:'Missing',unreadable:'Unreadable',draft:'Draft',ready:'Ready for customer review',accepted:'Accepted',signed:'Signed',not_required:'No signature required',passed:'Passed',failed:'Failed',review:'Review required'})[value] || String(value || '').replaceAll('_',' ')
    const endpoint = '/api/agent-pi/professional-task?sessionId=' + encodeURIComponent(sessionId || '')
    React.useEffect(() => { setResult(null); setDraft(null); setDirty(false); setError('');setTab('overview');fieldEdits.current={};taskRevision.current=-1;setConflicts([]) },[sessionId])
    React.useEffect(() => {
      if (!open || !sessionId) return
      const controller = new AbortController()
      let loading = false, pending = false
      const refresh = async () => {
        if (loading) {pending=true;return}
        pending=false
        loading = true
        try { const next = await api(endpoint,cwd(),{signal:controller.signal}); if (!controller.signal.aborted&&next.task.revision>=taskRevision.current) {taskRevision.current=next.task.revision;setResult(next);const task=structuredClone(next.task);task.brief=mergeTaskBriefEdits(task,fieldEdits.current,true).brief;task.questions=(task.questions || []).map(row=>fieldEdits.current['question.'+row.id]&&!row.provider?{...row,answer:fieldEdits.current['question.'+row.id].value}:row);setDraft(task);setError('');onTask?.(sessionId,next.task,next.binding)} }
        catch (e) {if (!controller.signal.aborted) setError(e.message)}
        finally {loading=false;if(pending&&!controller.signal.aborted)void refresh()}
      }
      void refresh()
      const timer = setInterval(refresh,5000), dispose = subscribe?.(sessionId,refresh)
      return () => { controller.abort();clearInterval(timer);dispose?.() }
    },[open,sessionId,endpoint])
    async function save(patch, allowConflicts=false) {
      setBusy(true);setError('');setMessage('')
      const edits=structuredClone(fieldEdits.current)
      let saved=false
      try {
        const latest=await api(endpoint,cwd());taskRevision.current=latest.task.revision;setResult(latest);onTask?.(sessionId,latest.task,latest.binding)
        if (patch.brief) {
          const merged=mergeTaskBriefEdits(latest.task,fieldEdits.current,allowConflicts)
          if (!merged.brief) {setConflicts(merged.conflicts);throw new Error(text===labels.zh?'这些字段在编辑期间有新变化，请核对后保留你的修正，或取消草稿采用最新内容。':'These fields changed while you were editing. Review before keeping your corrections or discarding the draft.')}
          patch={brief:merged.brief,questions:latest.task.questions.map(row=>fieldEdits.current['question.'+row.id]&&!row.provider?{...row,answer:fieldEdits.current['question.'+row.id].value}:row)}
        } else if (patch.deliverables) {
          const updates=new Map(patch.deliverables.map(row=>[row.id,row]))
          const accepting=latest.task.deliverables.some(row=>updates.get(row.id)?.status==='accepted'&&row.status!=='accepted')
          patch={deliverables:latest.task.deliverables.map(row=>({...row,...(updates.get(row.id)?.signature==='signed'?{signature:'signed'}:{}),...(updates.get(row.id)?.status==='accepted'?{status:'accepted'}:{})}))}
          if(accepting&&!latest.audit?.readyForCustomerReview)throw new Error(text===labels.zh?'交付状态已变化，请按最新检查结果复核。':'Delivery state changed. Review the latest checks.')
        }
        const next=await api(endpoint,cwd(),{method:'POST',body:JSON.stringify({revision:latest.task.revision,patch})})
        taskRevision.current=next.task.revision;fieldEdits.current={};setConflicts([]);setDraft(next.task);setResult(next);setDirty(false);setMessage(text.saved);onTask?.(sessionId,next.task,next.binding);saved=true
        if(patch.brief&&onUserAction&&Object.keys(edits).length){
          const adjustment=Object.entries(edits).map(([path,edit])=>{
            const key=path.replace(/^basis\./,'')
            const label=path.startsWith('question.')?latest.task.questions.find(row=>row.id===path.slice(9))?.question:text[key]||key
            return `${label}: ${Array.isArray(edit.value)?edit.value.join(', '):String(edit.value)}`
          }).join('\n')
          const executed=await onUserAction({sessionId,revision:next.task.revision,operationId:crypto.randomUUID(),command:{kind:'adjust_request',text:adjustment}})
          if(!executed?.task||!executed.interaction)throw new Error(text===labels.zh?'未收到执行器回执。':'No executor receipt was returned.')
          receiveAction(executed)
          if(['blocked','requires_executor','prepared'].includes(executed.interaction.dispatch))throw new Error(executed.interaction.reason)
          setMessage((text===labels.zh?'修正已保存。':'Corrections saved. ')+executed.interaction.reason)
        }
      }
      catch (e) {setError((saved?(text===labels.zh?'修正已保存，但执行调整尚未确认：':'Corrections were saved, but execution adjustment is unconfirmed: '):'')+e.message)} finally {setBusy(false)}
    }
    async function reload() {
      setBusy(true);setError('');setMessage('')
      try {const next=await api(endpoint,cwd());if(next.task.revision<taskRevision.current)return;taskRevision.current=next.task.revision;setResult(next);const task=structuredClone(next.task);task.brief=mergeTaskBriefEdits(task,fieldEdits.current,true).brief;task.questions=(task.questions || []).map(row=>fieldEdits.current['question.'+row.id]&&!row.provider?{...row,answer:fieldEdits.current['question.'+row.id].value}:row);setDraft(task);onTask?.(sessionId,next.task,next.binding)}
      catch(e){setError(e.message)} finally{setBusy(false)}
    }
    async function taskAction(action, values) {
      setBusy(true);setError('');setMessage('')
      try {
        const latest=await api(endpoint,cwd())
        const next=await api(endpoint,cwd(),{method:'POST',body:JSON.stringify({action,...values,revision:latest.task.revision,...(action==='directive_revoke'?{operationId:crypto.randomUUID()}: {})})})
        if(next.task.revision<taskRevision.current)return
        taskRevision.current=next.task.revision;setResult(next);setDraft(structuredClone(next.task));onTask?.(sessionId,next.task,next.binding)
        setMessage(action==='verify'?(text===labels.zh?'已核验实际成果，请查看审核结果和待解决项。':'Actual artifact verified. Review the receipt and unresolved items.'):(text===labels.zh?'已撤销该约束，后续执行与审核将采用最新要求。':'Constraint revoked. Execution and review will use the latest requirements.'))
      } catch(e){setError(e.message)} finally{setBusy(false)}
    }
    function receiveAction(next) {
      if(next.task.revision<taskRevision.current)return
      taskRevision.current=next.task.revision;setResult(next)
      const task=structuredClone(next.task)
      task.brief=mergeTaskBriefEdits(task,fieldEdits.current,true).brief
      setDraft(task);onTask?.(sessionId,next.task,next.binding)
    }
    const edit = (key,value,basis=false) => {const path=basis?'basis.'+key:key;fieldEdits.current[path]={baseValue:fieldEdits.current[path]?.baseValue??briefField(result.task.brief,path),value:key==='formats'?value.split(/[,，]/).map(row=>row.trim()).filter(Boolean):value};setDraft({...draft,brief:mergeTaskBriefEdits(result.task,fieldEdits.current,true).brief});setDirty(true);setMessage('');setConflicts([])}
    const field = (key,basis=false,multiline=false) => h('label',{key},text[key],h(multiline?'textarea':'input',{value:(basis?draft.brief.basis?.[key]:key==='formats'?(draft.brief.formats || []).join(', '):draft.brief[key]) || '',onChange:e=>edit(key,e.target.value,basis)}))
    const article = (id,title,body) => h('article',{key:id},h('h3',null,title),body)
    let body = null
    if (draft) {
      const task=result?.task||draft, model=taskOverviewModel(task), zh=text===labels.zh
      const project=binding||result?.binding||task.binding
      const provenance=task.briefProvenance?.objective
      const origin=zh?{user:'用户表达',source:'资料提取',inference:'系统推测',legacy:'已有记录'}:{user:'User request',source:'Source material',inference:'Inferred',legacy:'Previous record'}
      const status=zh?{explicit:'明确要求',confirmed:'已确认',provisional:'暂定理解',conflict:'存在冲突'}:{explicit:'Explicit',confirmed:'Confirmed',provisional:'Provisional',conflict:'Conflict'}
      const liveQuestion = pendingQuestion?.sessionId===sessionId && pendingQuestion.question ? pendingQuestion : null
      const recordedQuestions = model.questions.filter(row=>!liveQuestion || !(liveQuestion.callId && row.callId===liveQuestion.callId || liveQuestion.key && row.requestId===liveQuestion.key))
      const showQuestion = (row,live=false) => h('div',{key:row.id||row.key,className:'ap-guide-decision'},
        h('p',null,row.question),row.purpose&&h('p',{className:'ap-guide-muted'},row.purpose),
        (onClose||onOpenQuestion&&live)&&h('button',{type:'button',disabled:dirty,onClick:()=>live&&onOpenQuestion?onOpenQuestion(sessionId,row):onClose?.()},live?(row.state==='continued'?(zh?'补充答复':'Add a reply'):(zh?'回答这个问题':'Answer this question')):(zh?'在主对话中补充':'Add information in the conversation')))
      const execution = result?.execution
      const step = model.currentStep || (!project && task.plan?.find(row=>row.status==='pending' && !row.dependsOn?.length))
      const blocked = ['blocked','needs_review','paused'].includes(execution?.phase) && execution.reason
      const evidenceById = new Map((task.evidence || []).filter(row=>row.status==='verified' && row.kind!=='assumption').map(row=>[row.id,row]))
      const finding = visibleTaskFindings(task,true).filter(row=>row.status!=='superseded' && row.evidenceIds?.some(id=>evidenceById.has(id))).sort((a,b)=>(b.updatedRevision||0)-(a.updatedRevision||0))[0]
      const results = task.deliverables || []
      const preview = (row,label) => row.path && row.id && onOpenDeliverable
        ? h('button',{type:'button',disabled:dirty,'aria-label':(zh?'预览文件：':'Preview file: ')+(row.title||row.path),onClick:async()=>{
          try { await onOpenDeliverable(row.id,sessionId) }
          catch(e){ if(displayedSession.current===sessionId)setError((zh?'预览失败：':'Preview failed: ')+(e?.message||e)) }
        }},label)
        : label
      const affectedNames = new Map([
        ...(task.plan || []).map(row=>['plan:'+row.id,row.title]),
        ...results.map(row=>['deliverable:'+row.id,row.title||row.path]),
      ])
      if(tab==='overview') body=h(React.Fragment,null,
        article('understanding',zh?'这次要达成什么':'What we are aiming for',h(React.Fragment,null,
          h('p',{className:'ap-guide-objective'},task.brief.objective||(task.latestRequest?(zh?'已收到对话中的要求，任务目标待整理。':'Your request was received. The task goal has yet to be recorded.'):(zh?'在对话里说说你想拿到什么成果。':'Tell the agent what you want to receive.'))),
          provenance&&h('p',{className:'ap-guide-muted'},origin[provenance.origin]+' · '+status[provenance.status]),
          liveQuestion&&h('section',{'aria-label':text.unanswered},h('h4',null,liveQuestion.state==='continued'?(zh?'仍可补充':'You can still respond'):(zh?'待你明确':'Your input')),showQuestion(liveQuestion,true)),
          result?.task?.sessionId===sessionId&&result.correctionReceipts?.length>0&&h(Corrections,{key:sessionId,sessionId,receipts:result.correctionReceipts,zh,disabled:dirty}),
          blocked&&h('div',{'data-task-progress':'next'},h('h4',null,zh?'当前执行情况':'Execution status'),h('p',null,blocked)),
          !blocked&&step?.status==='blocked'&&h('div',{'data-task-progress':'next'},h('h4',null,zh?'这一步受阻':'This step is blocked'),h('p',null,step.title),step.gaps?.length>0&&h('p',null,step.gaps[0])),
          finding&&h('div',{'data-task-progress':'finding'},h('h4',null,zh?'最近有依据的发现':'Latest finding with evidence'),h('p',null,finding.status==='resolved'&&finding.resolution||finding.summary||finding.title),finding.status==='open'&&finding.goalImpact&&h('p',null,finding.goalImpact),...finding.evidenceIds.filter(id=>evidenceById.has(id)).slice(0,2).map(id=>sourceReference(h,evidenceById.get(id),openSource,language()))),
          results.length>0&&h('div',{'data-task-progress':'deliverables'},h('h4',null,zh?'已登记的成果':'Registered deliverables'),...results.slice(0,3).map(row=>h('p',{key:row.id},preview(row,row.title||row.path||row.id),' · ',displayState(row.status),' · ',row.verification?(zh?'核验记录：':'Verification: ')+displayState(row.verification.status):(zh?'尚无核验记录':'No verification record'))),h('button',{onClick:()=>setTab('delivery')},zh?'查看成果和核验记录':'View deliverables and checks')),
          !finding&&!results.length&&h('p',{className:'ap-guide-muted'},model.coverage.reviewed>0?(zh?'已复核资料：':'Sources reviewed: ')+model.coverage.reviewed:model.coverage.parsed>0?(zh?'已抽取资料：':'Sources extracted: ')+model.coverage.parsed:(zh?'有据可查的发现和成果将在这里显示。':'Findings with verified evidence and registered deliverables will appear here.')),
          !blocked&&step&&step.status!=='blocked'&&h('div',{'data-task-progress':'next'},h('h4',null,zh?'计划中的工作':'Planned work'),h('p',null,step.title)),
          recordedQuestions.length>0&&h('details',null,h('summary',null,zh?'任务记录中的待明确事项':'Open items in the task record'),recordedQuestions.map(row=>showQuestion(row))),
          h(Interaction,{sessionId,result,disabled:busy||dirty,onChanged:receiveAction,onOpenChat:onClose}),
          h('details',null,h('summary',null,zh?'查看目标细节':'Goal details'),task.brief.scope&&h('p',null,text.scope+'：'+task.brief.scope),task.brief.audience&&h('p',null,text.audience+'：'+task.brief.audience),h('button',{onClick:()=>setTab('goal')},zh?'修正某项理解':'Correct an item')))),
        project&&article('binding',zh?'与专业化工作台的关联':'Professional workbench connection',h(React.Fragment,null,
          project.projectGoal&&h('p',null,(zh?'项目总目标：':'Project goal: ')+project.projectGoal),
          h('p',null,(zh?'当前阶段：':'Current stage: ')+(project.stageLabel||project.stageId||text.empty)),
          h('p',{className:'ap-guide-muted'},zh?'本次任务为当前阶段贡献成果，项目总目标与阶段审批由工作台保留。':'This task contributes to the current stage. The workbench retains the project goal and stage approvals.'),h(StageControls,{sessionId,task,binding:project,onChanged:next=>next?receiveAction(next):reload()}))),
        h('details',null,h('summary',null,zh?'查看依据、约束与执行记录':'Evidence, constraints and execution records'),
        article('quality',zh?'专业执行口径':'Professional execution policy',h(React.Fragment,null,
          h('p',null,model.depthEnabled?(zh?'专业深度已启用：加强方法、证据与验收项审阅。':'Professional depth is on: enhanced methods, evidence and acceptance review.'):(zh?'基础专业检查持续生效；可在输入区主动开启专业深度。':'Core professional checks apply. Turn on professional depth in the composer for additional review.')),
          h('p',{className:'ap-guide-muted'},zh?'调整开关会保留已有依据、发现和检查记录。':'Changing the switch preserves evidence, findings and check records.'))),
        (model.constraints.length>0||model.corrections.length>0)&&article('constraints',zh?'持续生效的约束与最新修正':'Persistent constraints and latest corrections',h(React.Fragment,null,
          h('p',{className:'ap-guide-muted'},zh?'这些要求跨压缩保留；资料引用不构成用户指令，撤销会使相关成果重新待核验。':'These requirements survive compaction. Quoted documents do not establish user authority; revocation requires affected results to be checked again.'),
          ...model.constraints.map(row=>h('div',{key:row.id,'data-directive-id':row.id},h('p',null,row.text),h('p',{className:'ap-guide-muted'},(zh?'来自用户 · 任务版本 ':'From user · Task revision ')+row.updatedRevision),h('button',{disabled:busy||dirty,onClick:()=>taskAction('directive_revoke',{directiveId:row.id})},zh?'撤销这项约束':'Revoke this constraint'))),
          ...model.corrections.filter(row=>!model.constraints.some(active=>active.id===row.id)).map(row=>h('p',{key:row.id,className:'ap-guide-muted'},(row.kind==='revocation'?(zh?'已明确撤销：':'Explicitly revoked: '):(zh?'修正记录：':'Correction: '))+row.text)))),
        h('h3',null,zh?'围绕目标的发现':'Findings related to your goal'),
        task.findings?.length?renderTaskFindings(h,task,language(),openSource,{includeResolved:true,onOpenChat:onClose,renderActions:finding=>h(Interaction,{sessionId,result,finding,disabled:busy||dirty,onChanged:receiveAction,onOpenChat:onClose})}):h('p',{className:'ap-guide-muted'},zh?'实际分析形成的发现会记录在这里，并说明依据、目标影响和下一步。':'Findings from actual analysis appear here with their sources, impact on the goal and next action.'),
        renderTenderResponseCoverage(h,result?.responseCoverage,{locale:language(),compact:true,onOpenTask:()=>setTab('responses')}),
        h(EngineeringPanel,{sessionId,cwd:cwd(),hideEmpty:true}),
        article('progress',zh?'实际工作进展':'Actual work progress',h(React.Fragment,null,
          model.currentStep&&h('p',null,(zh?'当前重点：':'Current focus: ')+model.currentStep.title),
          h('div',{className:'ap-guide-progress'},h('span',null,(zh?'资料抽取：':'Source extraction: ')+model.coverage.parsed+'/'+model.coverage.total),
            h('span',null,(zh?'专业复核：':'Professional review: ')+model.coverage.reviewed+'/'+model.coverage.total),
            h('span',null,(zh?'缺失 / 不可读：':'Missing / unreadable: ')+model.coverage.missing+' / '+model.coverage.unreadable),
            h('span',null,(zh?'客户验收：':'Customer acceptance: ')+model.delivery.accepted+'/'+model.delivery.total)),
          model.coverage.total===0&&h('p',{className:'ap-guide-muted'},zh?'尚未登记资料检查对象，不推算完成率。':'No source inspection objects have been registered yet.'),
          h('button',{onClick:()=>setTab('plan')},text.plan),h('button',{onClick:()=>setTab('delivery')},text.delivery))),
        renderTaskExecution(h,result?.execution,language()),
        model.changes.length>0&&article('changes',zh?'调整记录':'Adjustment history',h(React.Fragment,null,...model.changes.slice(0,8).map(row=>{
          const names = (row.affectedRefs || []).map(ref=>affectedNames.get(ref)).filter(Boolean)
          return h('div',{key:row.sequence},h('p',null,row.summary),names.length>0&&h('p',{className:'ap-guide-muted'},(zh?'涉及：':'Applies to: ')+names.join(zh?'、':', ')))
        }))),
      ))
      if (tab==='responses') body = renderTenderResponseCoverage(h,result?.responseCoverage,{locale:language(),onOpenFile:(path,locator)=>window.dispatchEvent(new CustomEvent('agent-pi-open-file',{detail:{cwd:cwd(),path,locator}}))}) || h('p',{className:'ap-guide-muted'},zh?'当前项目尚未建立投标响应记录，可在主对话中继续。':'This project has no tender response record yet. Continue in the conversation.')
      if (tab==='goal') body = h(React.Fragment,null,field('objective',false,true),field('scope',false,true),field('audience'),
        h('label',null,text.profession,h('select',{value:draft.brief.profession,onChange:e=>edit('profession',e.target.value)},professions.map((value,index)=>h('option',{key:value,value},text===labels.zh?professionZh[index]:value)))),
        field('formats'),field('language'),field('deadline'),h('label',null,text.webDiligence,h('select',{value:draft.brief.webDiligence,onChange:e=>edit('webDiligence',e.target.value)},[['allowed',text===labels.zh?'允许任务相关公开尽调':'Allow task-related public diligence'],['ask',text===labels.zh?'需要时询问':'Ask when needed'],['forbidden',text===labels.zh?'仅使用已提供资料':'Use supplied materials only']].map(([value,label])=>h('option',{key:value,value},label)))),
        h('h3',null,text.unanswered),(draft.questions || []).filter(row=>!row.provider&&row.status!=='cancelled').map(row=>h('label',{key:row.id},row.question,h('textarea',{value:row.answer||'',onChange:e=>{fieldEdits.current['question.'+row.id]={value:e.target.value};setDraft({...draft,questions:draft.questions.map(q=>q.id===row.id?{...q,answer:e.target.value}:q)});setDirty(true)}}))))
      if (tab==='basis') body = h(React.Fragment,null,['country','location','employer','procurement','funding','contract','measurement'].map(key=>field(key,true)),h('h3',null,text.standards),(draft.brief.basis?.standards || []).map(row=>article(row.id || row.evidenceId+'-'+(row.title || row.name),row.title || row.name,h('p',null,[row.version,row.scope,row.evidenceId].filter(Boolean).join(' · ')))),h('h3',null,text.evidence),(draft.evidence || []).map(row=>article(row.id,row.title,h(React.Fragment,null,h('p',null,row.value),h('p',{className:'ap-guide-muted'},row.kind+' · '+displayState(row.status)+' · '+(row.basis||'')),sourceReference(h,row,openSource,language())))))
      if (tab==='plan') {
        const workbenchPlan=(draft.plan || []).filter(row=>row.id?.startsWith('workbench:')&&!row.id.includes(':execution:'))
        const executionPlan=(draft.plan || []).filter(row=>!row.id?.startsWith('workbench:')||row.id.includes(':execution:'))
        const planRows=rows=>rows.map(row=>article(row.id,row.title,h(React.Fragment,null,h('p',null,displayState(row.status)),h('p',{className:'ap-guide-muted'},(row.dependsOn || []).join(' → ')),(row.gaps || []).map((gap,index)=>h('p',{key:'g'+index},text.missing+': '+gap)),(row.supplements || []).map((supplement,index)=>h('p',{key:'s'+index},supplement)))))
        body=h(React.Fragment,null,renderTaskExecution(h,result?.execution,language()),h('p',null,draft.assessment||text.waiting),
          workbenchPlan.length>0&&h('section',{'aria-label':zh?'工作台阶段与实际门禁':'Workbench stages and actual gates'},h('h3',null,zh?'工作台阶段与实际门禁':'Workbench stages and actual gates'),...planRows(workbenchPlan)),
          executionPlan.length>0&&h('section',{'aria-label':workbenchPlan.length?(zh?'执行者登记的工作进度':'Agent-registered work progress'):text.plan},
            workbenchPlan.length>0&&h('h3',null,zh?'执行者登记的工作进度':'Agent-registered work progress'),
            workbenchPlan.length>0&&h('p',{className:'ap-guide-muted'},zh?'这些记录反映执行者登记的工作进度；完成不等于阶段审批或成果验收，不合计为项目完成率。':'These records reflect work registered by the agent. Completion does not establish stage approval or deliverable acceptance, and is not added to project completion.'),...planRows(executionPlan)),
          h('h3',null,text.source),(draft.coverage || []).map(row=>article(row.id,row.title,h('p',null,displayState(row.status)+' · '+(row.review||'')+' · '+row.locator))))
      }
      if (tab==='capabilities') body = result?.capabilities?.toSorted((a,b)=>['available','conditional','unavailable','not_applicable'].indexOf(a.status)-['available','conditional','unavailable','not_applicable'].indexOf(b.status)).map(capability=>{ const row=localizeCapability(capability,language());return article(row.id,row.title,h(React.Fragment,null,h('p',null,displayState(row.status)),h('p',null,row.description),h('p',{className:'ap-guide-muted'},row.owner+' · '+row.version),[...(row.reasons||[]),...(row.limitations||[]),...(row.supplements||[])].map((value,index)=>h('p',{key:index},value)))) })
      if (tab==='delivery') body = h(React.Fragment,null,
        h('p',null,result?.audit?.customerAccepted?text.accepted:result?.audit?.readyForCustomerReview?text.ready:text.review),
        result?.audit?.issues?.map((row,index)=>h('p',{key:index,className:'ap-guide-error'},row.detail)),
        (draft.deliverables || []).map(row=>article(row.id,row.title || row.path?.split(/[\\/]/).pop() || row.id,h(React.Fragment,null,
          h('p',null,preview(row,row.path)),h('p',null,displayState(row.status)+' · '+displayState(row.signature)),
          h('button',{disabled:busy||dirty,onClick:()=>taskAction('verify',{deliverableId:row.id})},zh?'核验实际成果':'Verify actual artifact'),
          row.verification?h('div',{'data-verification-status':row.verification.status},
            h('p',null,(zh?'审核凭据：':'Verification receipt: ')+displayState(row.verification.status)+' · '+row.verification.ruleVersion),
            h('p',{className:'ap-guide-muted'},(zh?'成果 SHA：':'Artifact SHA: ')+(row.verification.artifactSha256||'—')),
            h('p',{className:'ap-guide-muted'},(zh?'输入任务版本：':'Input task revision: ')+row.verification.taskRevision+' · '+(row.verification.inputFingerprint||'').slice(0,16)),
            ...Object.entries(row.verification.sourceHashes||{}).map(([path,hash])=>h('p',{key:path,className:'ap-guide-muted'},path+' · '+(hash|| (zh?'无法核验':'Unverified')))),
            ...(row.verification.unresolved||[]).map((value,index)=>h('p',{key:index,className:'ap-guide-error'},value)))
            :h('p',{className:'ap-guide-muted'},zh?'尚无实际文件审核凭据，不能验收；登记完成不代表已通过。':'No actual-file verification receipt yet. A completion record does not establish acceptance.'),
          (row.checks || []).map((check,index)=>h('p',{key:index},check.kind+' · '+displayState(check.status)+' — '+check.detail)),
          row.signature==='pending'?h('button',{disabled:busy||dirty,onClick:()=>save({deliverables:draft.deliverables.map(item=>item.id===row.id?{...item,signature:'signed'}:item)})},text.signature):null))),
        result?.audit?.readyForCustomerReview&&draft.deliverables?.every(row=>row.verification?.status==='passed'&&!row.verification.unresolved?.length)&&!result?.audit?.customerAccepted?h('button',{disabled:busy||dirty,onClick:()=>save({deliverables:draft.deliverables.map(row=>({...row,status:'accepted'}))})},text.accept):null)
    }
    const tabButton = key => h('button',{key,role:'tab','aria-selected':tab===key,onClick:()=>setTab(key)},key==='responses'?(text===labels.zh?'响应对照':'Response coverage'):text[key])
    return h('section',{className:'ap-task-guide','data-conversation-composer-overlay':'',role:'region','aria-label':text.title},h('header',null,h('h2',null,text.title),onClose?h('button',{onClick:onClose},text.close):null),h('nav',{'aria-label':text.title},['overview',...(result?.responseCoverage?['responses']:[]),'delivery'].map(tabButton),h('details',null,h('summary',null,text===labels.zh?'任务详情':'Task details'),['goal','basis','plan','capabilities'].map(tabButton))),h('main',null,error?h('p',{role:'alert',className:'ap-guide-error'},error):null,message?h('p',{role:'status'},message):null,conflicts.length>0?h('div',null,h('p',null,conflicts.join('、')),h('button',{disabled:busy,onClick:()=>save({brief:draft.brief,questions:draft.questions},true)},text===labels.zh?'保留我的修正并保存':'Keep my corrections and save')):null,!sessionId?h('p',null,text.noTask):draft?body:!error?h('p',{role:'status'},text===labels.zh?'正在读取本次任务…':'Loading the current task…'):null),h('footer',null,h('button',{disabled:busy,onClick:reload},text.refresh),dirty?h('button',{disabled:busy,onClick:()=>{fieldEdits.current={};setDraft(structuredClone(result.task));setDirty(false);setConflicts([]);setError('')}},text===labels.zh?'取消草稿':'Discard draft'):null,dirty?h('button',{disabled:busy||!draft,onClick:()=>save({brief:draft.brief,questions:draft.questions})},busy?text.saving:onUserAction?(text===labels.zh?'保存并调整执行':'Save and adjust execution'):text.save):null))
  }
}

