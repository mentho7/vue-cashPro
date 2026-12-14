/**
 * 报告导出（v3.0.0）
 *
 *   buildMarkdown()     — 结构化摘要（观点 / 情绪 / 方向 / 评级 / 复盘 / 命中统计）
 *   buildFullMarkdown() — 摘要 + fullReport 原文，下载用这一份
 *   downloadText()      — 触发浏览器下载
 *
 * 为什么不引第三方库：整条链路只是拼字符串，自己写反而能精确控制输出格式。
 */

/* ─── Markdown 导出 ───────────────────────── */

const pad2 = n => String(n).padStart(2, '0')

/* 命中结果归一化：与 dataLoader 保持同一套映射 */
function normalizeHit(raw) {
  const v = String(raw || '').trim()
  if (!v) return ''
  if (v === '对' || v === '命中' || v === '正确' || v === '准确') return '准确命中'
  if (v === '部分命中' || v === '部分' || v === '偏差') return '小幅偏差'
  if (v === '错' || v === '错误' || v === '未命中') return '明显偏差'
  return v
}

function todayCn() {
  const d = new Date()
  return `${d.getFullYear()}年${pad2(d.getMonth() + 1)}月${pad2(d.getDate())}日`
}

/**
 * 把 latest（buildLatest 的产物）+ 历史统计拼成 Markdown。
 * 缺失字段整段跳过，不输出空标题。
 */
export function buildMarkdown(latest, history = []) {
  const lines = []
  const date = latest?.date || ''

  lines.push(`# CashPro ${date} 交易观点预测`)
  lines.push('')
  lines.push(`> 导出于 ${todayCn()} · https://minthol.cn`)
  lines.push('')

  if (latest?.summary) {
    lines.push('## 观点摘要')
    lines.push('')
    lines.push(latest.summary)
    lines.push('')
  }

  if (latest?.sentiment) {
    lines.push('## 散户情绪')
    lines.push('')
    lines.push(`**${latest.sentiment}**`)
    lines.push('')
  }

  const bullish = latest?.bullishDirections || []
  const bearish = latest?.bearishDirections || []

  if (bullish.length || bearish.length) {
    lines.push('## 方向判断')
    lines.push('')
    if (bullish.length) lines.push(`- **利好**：${bullish.join('、')}`)
    if (bearish.length) lines.push(`- **利空**：${bearish.join('、')}`)
    lines.push('')
  }

  const ranking = latest?.ranking
  if (ranking && typeof ranking === 'object') {
    const tiers = [
      ['夯', 's'],
      ['顶级', 'a'],
      ['人上人', 'b'],
      ['npc', 'c'],
      ['拉完了', 'd'],
    ]
    lines.push('## 板块研究评级')
    lines.push('')
    lines.push('| 档位 | 板块 |')
    lines.push('|---|---|')
    tiers.forEach(([label, key]) => {
      const sectors = Array.isArray(ranking[key]) ? ranking[key].filter(Boolean) : []
      lines.push(`| ${label} | ${sectors.length ? sectors.join('、') : '—'} |`)
    })
    lines.push('')
  }

  if (latest?.hitResult || latest?.afterHoursSummary) {
    lines.push('## 复盘')
    lines.push('')
    if (latest.hitResult) lines.push(`- **命中结果**：${latest.hitResult}`)
    if (latest.afterHoursSummary) lines.push(`- **盘后总结**：${latest.afterHoursSummary}`)
    lines.push('')
  }

  const stats = hitStats(history)
  if (stats.total) {
    lines.push('## 历史命中统计')
    lines.push('')
    lines.push(`- 统计区间：${history[history.length - 1].date} — ${history[0].date}`)
    lines.push(`- 交易日数：${stats.total}`)
    lines.push(`- 准确命中：${stats.accurate} 次（${stats.accuratePct.toFixed(1)}%）`)
    lines.push(`- 小幅偏差：${stats.partial} 次`)
    lines.push(`- 明显偏差：${stats.deviation} 次`)
    lines.push('')
  }

  lines.push('---')
  lines.push('')
  lines.push('*本内容由 AI 生成，仅供参考，不构成投资建议。市场有风险，投资需谨慎。*')
  lines.push('')

  return lines.join('\n')
}

/**
 * 下载用 Markdown：结构化摘要 + fullReport 原文。
 *
 * 摘要是给「扫一眼」用的，fullReport 才是数据里唯一完整的那份
 * （模块 1~9、全部表格都在里面）。缺一个都算丢数据，所以两段都写。
 */
export function buildFullMarkdown(latest, history = []) {
  const head = buildMarkdown(latest, history)
  const report = String(latest?.fullReport || '').trim()

  if (!report) {
    return [
      head,
      '> 当日数据未提供 fullReport 全文，以上摘要即全部可用内容。',
      '',
    ].join('\n')
  }

  return [
    head,
    '<!-- 以下为 fullReport 原文，完整未删改 -->',
    '',
    report,
    '',
  ].join('\n')
}

/** 命中结果统计 */
export function hitStats(history = []) {
  const total = history.length
  let accurate = 0
  let partial = 0
  let deviation = 0

  history.forEach(row => {
    // 线上存在「对」等简写，必须走统一归一化，否则真实数据会统计成 0
    const hit = normalizeHit(row.hitResult)
    if (hit === '准确命中') accurate++
    else if (hit === '小幅偏差') partial++
    else if (hit === '明显偏差') deviation++
  })

  return {
    total,
    accurate,
    partial,
    deviation,
    accuratePct: total ? (accurate / total) * 100 : 0,
  }
}

/* ─── 下载 ────────────────────────────────── */

/** 触发浏览器下载；返回是否成功 */
export function downloadText(filename, text, mime = 'text/markdown;charset=utf-8') {
  try {
    const blob = new Blob([text], {type: mime})
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    // 立即 revoke 会让部分浏览器取消下载，延迟释放
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    return true
  } catch (err) {
    console.error('[CashPro] 下载失败:', err)
    return false
  }
}
