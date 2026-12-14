/**
 * 报告导出（v2.8.0）
 *
 * 纯前端实现，不引入任何第三方依赖：
 *   buildMarkdown() — 把当日数据拼成 Markdown 文本
 *   renderPoster()  — 用原生 Canvas 2D 绘制分享图（无需 html2canvas）
 *
 * 之所以手写 Canvas 而不是用 html2canvas：
 *   1. html2canvas 体积大（~200kB），为一个导出按钮引入不划算；
 *   2. 本站布局是固定的深蓝卡片，手绘反而更可控，也能精确控制导出尺寸。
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

/** 命中结果统计，供 Markdown 与海报共用 */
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

/* ─── Canvas 分享图 ───────────────────────── */

const POSTER = {
  width: 1080,
  height: 1620,
  pad: 72,
  bg: '#0B1A35',
  cardBg: 'rgba(22,36,58,0.92)',
  border: '#2A3855',
  textPrimary: '#F2F5FA',
  textBody: '#D6DDEC',
  textMuted: '#6A7892',
  gold: '#C7A86A',
  blue: '#2C63E6',
  blueLight: '#7FB0FF',
  green: '#16B981',
  red: '#F2545B',
  tierColors: ['#F2545B', '#C7A86A', '#A78BFA', '#8A9BB8', '#707C90'],
  tierLabels: ['夯', '顶级', '人上人', 'npc', '拉完了'],
  tierKeys: ['s', 'a', 'b', 'c', 'd'],
}

const FONT = '"Noto Sans SC", -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif'

/** 文本按最大宽度折行 */
function wrapText(ctx, text, maxWidth) {
  const chars = [...String(text || '')]
  const lines = []
  let line = ''

  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(line)
      line = ''
      continue
    }
    const test = line + ch
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = ch
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines
}

/** 圆角矩形路径 */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/**
 * 绘制分享海报，返回 canvas。
 * 内容按需堆叠，画不下的区块自动省略（不会溢出画布）。
 */
export function renderPoster(latest, history = []) {
  const W = POSTER.width
  const H = POSTER.height
  const PAD = POSTER.pad
  const innerW = W - PAD * 2

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')

  /* 背景 */
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#050B1A')
  bg.addColorStop(1, POSTER.bg)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  /* 极光光斑 */
  const glow = (cx, cy, r, color) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
  glow(W * 0.15, H * 0.25, 520, 'rgba(45,180,200,0.28)')
  glow(W * 0.9, H * 0.12, 460, 'rgba(64,199,220,0.22)')
  glow(W * 0.75, H * 0.8, 560, 'rgba(80,130,240,0.20)')

  let y = PAD

  /* ── 顶部品牌 ── */
  ctx.fillStyle = POSTER.blue
  roundRect(ctx, PAD, y, 56, 56, 14)
  ctx.fill()

  ctx.fillStyle = '#FFFFFF'
  ctx.font = `700 34px ${FONT}`
  ctx.textBaseline = 'middle'
  ctx.fillText('M', PAD + 16, y + 30)

  ctx.fillStyle = POSTER.textPrimary
  ctx.font = `700 38px ${FONT}`
  ctx.fillText('CashPro', PAD + 74, y + 30)

  ctx.fillStyle = POSTER.textMuted
  ctx.font = `400 22px ${FONT}`
  ctx.textAlign = 'right'
  ctx.fillText(latest?.date || '', W - PAD, y + 30)
  ctx.textAlign = 'left'

  y += 100

  /* ── 主标题 ── */
  ctx.fillStyle = POSTER.gold
  ctx.font = `600 26px ${FONT}`
  ctx.fillText('当日交易观点预测', PAD, y)
  y += 48

  ctx.fillStyle = POSTER.textPrimary
  ctx.font = `800 60px ${FONT}`
  ctx.fillText('洞察市场先机', PAD, y)
  y += 74
  ctx.fillText('让决策更清晰', PAD, y)
  y += 80

  /* ── 情绪 + 方向卡 ── */
  const cardX = PAD
  const cardW = innerW
  let cardY = y

  const sentiment = latest?.sentiment || '—'
  const bullish = latest?.bullishDirections || []
  const bearish = latest?.bearishDirections || []
  const summary = latest?.summary || ''

  ctx.font = `400 24px ${FONT}`
  const summaryLines = wrapText(ctx, summary, cardW - 56).slice(0, 4)

  const cardH = 96 + summaryLines.length * 40 + (bullish.length || bearish.length ? 84 : 0)

  ctx.fillStyle = POSTER.cardBg
  roundRect(ctx, cardX, cardY, cardW, cardH, 24)
  ctx.fill()
  ctx.strokeStyle = POSTER.border
  ctx.lineWidth = 2
  ctx.stroke()

  let cy = cardY + 40

  /* 情绪胶囊 */
  ctx.font = `700 26px ${FONT}`
  const sentW = ctx.measureText(sentiment).width + 56
  const sentColor = sentiment === '乐观' ? POSTER.red
    : sentiment === '悲观' ? POSTER.green
      : POSTER.gold
  ctx.fillStyle = hexA(sentColor, 0.16)
  roundRect(ctx, cardX + 28, cy - 22, sentW, 46, 23)
  ctx.fill()
  ctx.strokeStyle = hexA(sentColor, 0.45)
  ctx.stroke()

  ctx.fillStyle = sentColor
  ctx.textBaseline = 'middle'
  ctx.fillText(sentiment, cardX + 56, cy + 1)

  ctx.fillStyle = POSTER.textMuted
  ctx.font = `400 22px ${FONT}`
  ctx.textAlign = 'right'
  ctx.fillText('散户情绪', cardX + cardW - 28, cy + 1)
  ctx.textAlign = 'left'

  cy += 62

  /* 摘要 */
  ctx.fillStyle = POSTER.textBody
  ctx.font = `400 24px ${FONT}`
  summaryLines.forEach(line => {
    ctx.fillText(line, cardX + 28, cy)
    cy += 40
  })

  /* 方向标签 */
  if (bullish.length || bearish.length) {
    cy += 12
    let tx = cardX + 28
    ctx.font = `500 22px ${FONT}`

    const drawTag = (text, color) => {
      const tw = ctx.measureText(text).width + 32
      if (tx + tw > cardX + cardW - 28) return
      ctx.fillStyle = hexA(color, 0.14)
      roundRect(ctx, tx, cy - 18, tw, 36, 18)
      ctx.fill()
      ctx.strokeStyle = hexA(color, 0.4)
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.fillStyle = color
      ctx.textBaseline = 'middle'
      ctx.fillText(text, tx + 16, cy + 1)
      tx += tw + 12
    }

    bullish.slice(0, 3).forEach(d => drawTag(d, POSTER.red))
    bearish.slice(0, 3).forEach(d => drawTag(d, POSTER.green))
    cy += 36
  }

  y = cardY + cardH + 44

  /* ── 评级 ── */
  const ranking = latest?.ranking
  if (ranking && typeof ranking === 'object') {
    ctx.fillStyle = POSTER.gold
    ctx.font = `600 26px ${FONT}`
    ctx.fillText('板块研究评级', PAD, y)
    y += 44

    POSTER.tierKeys.forEach((key, i) => {
      if (y > H - 340) return
      const sectors = Array.isArray(ranking[key]) ? ranking[key].filter(Boolean) : []
      const rowH = 52
      ctx.fillStyle = 'rgba(15,26,46,0.6)'
      roundRect(ctx, PAD, y, innerW, rowH, 14)
      ctx.fill()

      ctx.fillStyle = POSTER.tierColors[i]
      ctx.fillRect(PAD, y + 8, 5, rowH - 16)

      ctx.font = `700 22px ${FONT}`
      ctx.textBaseline = 'middle'
      ctx.fillText(POSTER.tierLabels[i], PAD + 24, y + rowH / 2)

      ctx.font = `400 21px ${FONT}`
      ctx.fillStyle = sectors.length ? POSTER.textBody : POSTER.textMuted
      const text = sectors.length ? sectors.join(' · ') : '—'
      const maxW = innerW - 180
      let line = text
      while (ctx.measureText(line).width > maxW && line.length > 1) {
        line = line.slice(0, -2) + '…'
      }
      ctx.fillText(line, PAD + 150, y + rowH / 2)

      y += rowH + 10
    })

    y += 20
  }

  /* ── 命中统计 ── */
  const stats = hitStats(history)
  if (stats.total && y < H - 300) {
    ctx.fillStyle = POSTER.gold
    ctx.font = `600 26px ${FONT}`
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('历史命中统计', PAD, y)
    y += 40

    const boxH = 130
    ctx.fillStyle = POSTER.cardBg
    roundRect(ctx, PAD, y, innerW, boxH, 24)
    ctx.fill()
    ctx.strokeStyle = POSTER.border
    ctx.lineWidth = 2
    ctx.stroke()

    const cells = [
      {label: '准确命中率', value: `${stats.accuratePct.toFixed(1)}%`, color: '#3A7BD5'},
      {label: '交易日', value: String(stats.total), color: POSTER.textPrimary},
      {label: '小幅偏差', value: String(stats.partial), color: '#D9B44A'},
      {label: '明显偏差', value: String(stats.deviation), color: '#5A6C8A'},
    ]
    const cellW = innerW / cells.length

    cells.forEach((cell, i) => {
      const cx = PAD + cellW * i + cellW / 2
      ctx.textAlign = 'center'
      ctx.fillStyle = cell.color
      ctx.font = `800 44px ${FONT}`
      ctx.fillText(cell.value, cx, y + 66)
      ctx.fillStyle = POSTER.textMuted
      ctx.font = `400 20px ${FONT}`
      ctx.fillText(cell.label, cx, y + 104)
      ctx.textAlign = 'left'
    })

    y += boxH + 30
  }

  /* ── 页脚 ── */
  ctx.fillStyle = POSTER.textMuted
  ctx.font = `400 20px ${FONT}`
  ctx.textAlign = 'center'
  ctx.fillText('本内容由 AI 生成，仅供参考，不构成投资建议。市场有风险，投资需谨慎。', W / 2, H - PAD - 20)
  ctx.fillStyle = POSTER.blueLight
  ctx.fillText('minthol.cn', W / 2, H - PAD + 14)
  ctx.textAlign = 'left'

  return canvas
}

/** #RRGGBB → rgba(r,g,b,a) */
function hexA(hex, alpha) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** canvas → PNG Blob 下载 */
export async function downloadPoster(latest, history = []) {
  try {
    const canvas = renderPoster(latest, history)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('海报生成失败')

    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `CashPro-${latest?.date || 'report'}.png`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    return true
  } catch (err) {
    console.error('[CashPro] 海报导出失败:', err)
    return false
  }
}
