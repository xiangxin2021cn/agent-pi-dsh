// Local scenario estimates only. They do not post transactions or approve a baseline.
function amount(text) {
  const value = String(text ?? '').trim()
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ? Number(value) : NaN
}

export function earnedValue(input) {
  const [bac, pv, ev, ac] = ['bac', 'pv', 'ev', 'ac'].map(key => amount(input[key]))
  if (![bac, pv, ev, ac].every(n => Number.isFinite(n) && n >= 0) || bac === 0 || pv > bac || ev > bac) return null
  const etc = String(input.etc ?? '').trim() ? amount(input.etc) : null
  if (etc !== null && (!Number.isFinite(etc) || etc < 0)) return null
  const cpi = ac > 0 ? ev / ac : null
  const eac = cpi > 0 ? bac / cpi : null
  return { cv: ev - ac, sv: ev - pv, cpi, spi: pv > 0 ? ev / pv : null,
    eac, vac: eac === null ? null : bac - eac, remaining: bac - ev, bottomUp: etc === null ? null : ac + etc }
}

function npv(cash, rate) {
  // Year zero is undiscounted. Later flows occur at successive year ends.
  return cash.reduceRight((pv, flow) => flow + pv / (1 + rate), 0)
}

function conventionalIrr(cash) {
  // A later outflow after an inflow can yield multiple roots.
  const firstInflow = cash.findIndex(value => value > 0)
  if (cash[0] >= 0 || firstInflow < 1 || cash.slice(firstInflow).some(value => value < 0)) return null
  let low = -1
  let high = 1
  while (npv(cash, high) > 0 && Number.isFinite(high)) high *= 2
  if (!Number.isFinite(high)) return null
  for (let i = 0; i < 80; i++) {
    const rate = (low + high) / 2
    if (npv(cash, rate) > 0) low = rate
    else high = rate
  }
  return high > -1 ? high * 100 : null
}

export function valueScenarios(input) {
  const rate = amount(input.rate) / 100
  if (!Number.isFinite(rate) || rate <= -1) return null
  const parse = text => String(text ?? '').trim().split(/[,，\n\t]/).map(amount)
  const base = parse(input.base)
  const other = String(input.other ?? '').trim() ? parse(input.other) : null
  if (base.length < 2 || (other && base.length !== other.length)) return null
  const values = []
  for (const cash of other ? [base, other] : [base]) {
    if (!cash.every(Number.isFinite)) return null
    const value = npv(cash, rate)
    if (!Number.isFinite(value)) return null
    let balance = cash[0]
    let payback = null
    if (balance < 0) {
      for (let year = 1; year < cash.length; year++) {
        balance += cash[year]
        if (balance >= 0) { payback = year; break }
      }
    }
    values.push({ npv: value, irr: conventionalIrr(cash), payback })
  }
  return { years: base.length - 1, base: values[0], other: values[1], delta: other ? values[1].npv - values[0].npv : null }
}

export function createFinancialControls(React) {
  const h = React.createElement
  return function FinancialControls({ project, locale }) {
    const [input, setInput] = React.useState({})
    const [copied, setCopied] = React.useState('')
    const t = (zh, en) => String(locale).startsWith('zh') ? zh : en
    const invest = project.module === 'investment'
    const title = invest ? t('年度现金流情景对比', 'Annual cash flow scenarios') : t('挣值与完工成本预测', 'Earned value and completion forecast')
    const basis = invest
      ? t('从第 0 年开始逐年输入净现金流，逗号分隔。第 0 年不折现，其后按年末折现。两情景使用相同币种、税费与折现口径。', 'Enter net cash flows from year 0, separated by commas. Discount subsequent year-end flows only. Use the same currency, tax basis and discount convention.')
      : t('输入同一基准、同一数据日期的累计金额。EAC 假设当前成本效率延续。进度偏差按金额计，工期影响需复核关键线路。', 'Enter cumulative amounts for the same baseline and data date. EAC assumes current cost efficiency continues. SV is monetary. Check time impact on the critical path.')
    const fields = [
      ['date', invest ? t('估值日', 'Valuation date') : t('数据日期', 'Data date'), 'date'],
      ['unit', t('币种与单位', 'Currency and unit')],
      ['source', t('来源、版本与假设', 'Source, version and assumptions')],
      ...(invest ? [
        ['rate', t('年折现率 (%)', 'Annual discount rate (%)')],
        ['base', t('基准净现金流', 'Base net cash flows')],
        ['other', t('对比净现金流（可选）', 'Alternative net cash flows (optional)')],
      ] : [
        ['bac', t('完工预算 BAC', 'Budget at completion (BAC)')],
        ['pv', t('计划价值 PV', 'Planned value (PV)')],
        ['ev', t('挣值 EV', 'Earned value (EV)')],
        ['ac', t('实际成本 AC', 'Actual cost (AC)')],
        ['etc', t('自下而上剩余估算 ETC（可选）', 'Bottom-up ETC (optional)')],
      ]),
    ]
    const result = invest ? valueScenarios(input) : earnedValue(input)
    const metrics = !result ? [] : invest ? [
      [t('年数', 'Years'), result.years], [t('基准 NPV', 'Base NPV'), result.base.npv], [t('基准 IRR (%)', 'Base IRR (%)'), result.base.irr],
      [t('基准首次回收年', 'Base payback year'), result.base.payback],
      ...(result.other ? [[t('对比 NPV', 'Alternative NPV'), result.other.npv], [t('对比 IRR (%)', 'Alternative IRR (%)'), result.other.irr],
        [t('对比首次回收年', 'Alternative payback year'), result.other.payback], ['Δ NPV', result.delta]] : []),
    ] : [
      ['CV = EV − AC', result.cv], ['SV = EV − PV', result.sv], ['CPI = EV / AC', result.cpi], ['SPI = EV / PV', result.spi],
      ['EAC = BAC / CPI', result.eac], ['VAC = BAC − EAC', result.vac], [t('未完工作预算', 'Budget of remaining work'), result.remaining],
      ...(result.bottomUp === null ? [] : [[t('自下而上 EAC = AC + ETC', 'Bottom-up EAC = AC + ETC'), result.bottomUp]]),
    ]
    const format = value => Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 4, signDisplay: 'negative' }) : '—'
    const note = invest
      ? t('仅对期初流出且仅一次由负转正的现金流显示 IRR。首次回收按未折现累计现金流首次非负的年末计，Δ NPV 为对比减基准。', 'IRR is shown for conventional cash flows only. Payback is the first year end with nonnegative cumulative undiscounted cash flow. Δ NPV is alternative minus base.')
      : t('分母为零时显示 — 。负偏差需核查实际成本、计量进度与未入账应计。', 'A zero denominator gives —. For adverse variances, check costs, measured progress and accruals.')
    const missing = t('待核实', 'Unverified')
    const report = [project.name, title, basis, ...fields.map(([key, label]) => label + '  ' + (input[key]?.trim() || missing)),
      ...metrics.map(([label, value]) => label + '  ' + format(value)), note].join('\n')
    return h('section', { className: 'ap-sec', 'aria-label': title },
      h('h2', null, title),
      h('p', { className: 'ap-sub' }, basis),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,170px),1fr))', gap: 8 } },
        fields.map(([key, label, type]) => h('label', { key, style: { fontSize: 12, minWidth: 0 } }, label,
          h('input', { type: type || 'text', value: input[key] || '', dir: 'auto',
            onChange: event => { setCopied(''); setInput({ ...input, [key]: event.target.value }) } }),
        )),
      ),
      !result ? h('p', { className: 'ap-sub' }, invest
        ? t('请填年折现率（大于 −100%）及至少两期金额。对比情景期数须一致，金额不加千位符。', 'Enter a rate above −100% and at least two amounts. Match periods and omit thousands separators.')
        : t('BAC、PV、EV、AC 必填，各项金额均非负，BAC 须大于零，PV 和 EV 不超过 BAC。', 'Enter non-negative amounts for BAC, PV, EV and AC. BAC must be positive and at least as large as PV and EV.')) :
        h('div', { 'aria-live': 'polite', style: { marginTop: 12 } },
          h('div', { className: 'ap-row' }, metrics.map(([label, value]) => h('div', { key: label, style: { minWidth: 110, overflowWrap: 'anywhere' } },
            h('div', { className: 'ap-sub' }, label), h('strong', { dir: 'ltr' }, format(value))))),
          h('p', { className: 'ap-sub' }, note),
          h('div', { className: 'ap-row' },
            h('button', { type: 'button', className: 'ap-btn', onClick: async () => {
              try { await navigator.clipboard.writeText(report); setCopied(t('已复制', 'Copied')) }
              catch { setCopied(t('无法写入剪贴板', 'Clipboard unavailable')) }
            } }, t('复制试算底稿', 'Copy workpaper')),
            h('span', { className: 'ap-sub' }, copied || t('仅本页试算，未填写的依据标为待核实。', 'Local estimate only. Missing inputs are marked unverified.')),
          ),
        ),
    )
  }
}
