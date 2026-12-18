<template>
  <section class="section">
    <div class="section-header">
      <div class="section-tag">
        <div class="section-tag-line"></div>
        <span class="section-tag-label">历史记录</span>
      </div>
      <h2 class="section-title">历史预测成功率</h2>
      <p class="section-sub">基于真实行情回溯验证，准确与偏差全部透明可查，绝不含糊。</p>
    </div>

    <!-- 图表可视化（v2.7.0）：基于已拉取的历史 JSON 聚合，无需后端 -->
    <div v-if="history.length" class="charts-row">
      <!-- 左侧：近 5 个复盘日评级分布环形图（截图风格） -->
      <div class="chart-card chart-pie-hit">
        <div class="chart-card-header">
          <div class="chart-title">近 {{ REVIEW_WINDOW }} 个复盘日评级分布</div>
          <div class="chart-subtitle">{{ windowLabel }}</div>
        </div>

        <div v-if="pieTotal > 0" class="donut-chart-wrap">
          <!-- 环形图：粗线条、截图风格 -->
          <svg class="donut-svg" role="img" :aria-label="`准确命中率 ${accuratePct}%`" viewBox="0 0 200 200">
            <!-- 背景环 -->
            <circle cx="100" cy="100" fill="none" r="70" stroke="rgba(255,255,255,0.08)" stroke-width="24" />
            <!-- 数据段：stroke-dasharray 方式 -->
            <circle
              v-for="seg in donutSegments"
              :key="seg.label"
              :stroke="seg.color" :stroke-dasharray="seg.dashArray" :stroke-dashoffset="seg.dashOffset"
              class="donut-segment"
              cx="100"
              cy="100"
              fill="none"
              r="70"
              stroke-linecap="round"
              stroke-width="24"
              transform="rotate(-90 100 100)"
            />
            <!-- 中心文字 -->
            <text fill="#F2F5FA" font-size="28" font-weight="800" text-anchor="middle" x="100" y="94">
              {{ accuratePct }}%
            </text>
            <text fill="#6A7892" font-size="10" text-anchor="middle" x="100" y="118">
              准确命中率
            </text>
          </svg>

          <!-- 右侧图例 -->
          <div class="chart-legend compact">
            <div v-for="item in pieStats" :key="item.label" class="chart-legend-item">
              <div :style="{ background: item.color }" class="chart-legend-dot"></div>
              <span class="chart-legend-name">{{ item.label }}</span>
              <span class="chart-legend-val">{{ item.pct.toFixed(1) }}%</span>
            </div>
          </div>
        </div>
        <!-- 有历史行但窗口内没有可归类的样本：不显示 0.0%，明确告知无样本 -->
        <EmptyState
          v-else
          hint="历史行中没有可归类的命中结果，暂不计算准确命中率。"
          title="暂无有效复盘日"
          variant="block"
        />
      </div>

      <slot name="timeline" />
    </div>

    <div v-if="history.length" class="charts-row">
      <SentimentTrendChart :history="history" />
      <ScoreTrendChart :history="history" />
    </div>

    <!-- 历史数据不完整提示：部分日期请求失败或缺文件，历史表会缺行 -->
    <div v-if="incomplete" class="data-notice" role="status">
      <div class="data-notice-main">
        <span aria-hidden="true" class="data-notice-icon">!</span>
        <div class="data-notice-text">
          <p class="data-notice-title">历史数据不完整</p>
          <p class="data-notice-desc">
            有 {{ failedDates.length }} 个日期的数据未能完整取回，历史表与成功率统计可能偏少。
            <button class="data-notice-toggle" type="button" @click="showFailed = !showFailed">
              {{ showFailed ? '收起' : '查看受影响日期与原因' }}
            </button>
          </p>
          <ul v-if="showFailed" class="data-notice-dates">
            <li v-for="date in failedDates" :key="date">
              <strong>{{ date }}</strong>：
              <template v-for="(item, idx) in failuresFor(date)" :key="idx">{{ item }}；</template>
            </li>
          </ul>
        </div>
      </div>
      <button class="data-notice-retry" type="button" @click="$emit('retry-history')">重新加载历史</button>
    </div>

    <RankingHeatmapChart v-if="history.length" :history="history" />

    <details v-if="sectorPerformance.length" class="cashpro-details">
      <summary>查看历史板块命中率</summary>
      <p>统计已加载历史中有明确看涨或看跌结论且已结算的板块。</p>
      <div class="cashpro-data-grid">
        <div v-for="item in sectorPerformance" :key="item.name" class="card cashpro-data-item">
          <strong>{{ item.name }}</strong>
          <span>{{ item.hits }}/{{ item.settled }} · {{ item.rate }}%</span>
        </div>
      </div>
    </details>

    <!-- Table -->
    <div v-if="history.length" class="table-shell">
      <div class="table-head">
        <span class="table-th">日期</span>
        <span class="table-th">情绪</span>
        <span class="table-th">观点摘要</span>
        <span class="table-th">利好方向</span>
        <span class="table-th">利空方向</span>
        <span class="table-th">命中结果</span>
        <span class="table-th">盘后总结</span>
      </div>

      <div class="table-body">
        <div
          v-for="row in rows"
          :key="row.date"
          :class="['table-row', {'table-row-clickable': row._openable}]"
          :title="row._openable ? '点击查看当日完整盘前计划' : '当日暂无完整报告'"
        >
          <span class="table-td table-td-date">
            <button
              v-if="row._openable"
              :aria-label="`查看 ${row.date} 完整盘前计划`"
              class="table-row-open"
              type="button"
              @click="openDoc(row)"
            >{{ row.date }}</button>
            <template v-else>{{ row.date }}</template>
          </span>
          <span :class="resentimentClass(row)" class="table-td table-td-sentiment">
            {{ row._sentiment }}
          </span>
          <span class="table-td table-td-summary">{{ row._summary }}</span>
          <span class="table-td table-td-tags">
            <span v-for="d in row._bullish" :key="d" :title="d" class="table-tag-inline dir-tag-bullish">{{ d }}</span>
          </span>
          <span class="table-td table-td-tags">
            <span v-for="d in row._bearish" :key="d" :title="d" class="table-tag-inline dir-tag-bearish">{{ d }}</span>
          </span>
          <span :class="hitResultClass(row.hitResult)" class="table-td table-td-hit">
            <template v-if="row.hitResult">{{ hitResultLabel(row.hitResult) }}</template>
            <EmptyState v-else title="—" variant="inline" />
          </span>
          <span class="table-td table-td-after">
            <template v-if="row._after">{{ row._after }}</template>
            <EmptyState v-else title="—" variant="inline" />
          </span>
        </div>
      </div>

      <div class="table-footer">
        * AI 分析仅供参考，不构成投资建议。市场有风险，投资需谨慎。
      </div>
    </div>

    <!-- 无历史行时的空态与失败提示由外层 SectionBoundary 统一负责，这里不重复渲染 -->
  </section>
</template>

<script setup>
import {computed, ref, watch} from 'vue'
import {sectorPerformance as aggregateSectors} from '../utils/sectors.js'
import {
  hitResultClass,
  hitResultLabel,
  hitResultColor, hitStats, REVIEW_CATEGORIES, REVIEW_WINDOW,
  sentimentLabel,
  sentimentTextClass,
} from '../utils/review.js'
import EmptyState from './EmptyState.vue'
import SentimentTrendChart from './SentimentTrendChart.vue'
import ScoreTrendChart from './ScoreTrendChart.vue'
import RankingHeatmapChart from './RankingHeatmapChart.vue'

const props = defineProps({
  history: { type: Array, required: true },
  /* 请求失败的历史日期：非空表示本次加载不完整 */
  failedDates: { type: Array, default: () => [] },
  /* 失败明细：[{date, file: 'morning'|'evening', kind, reason}] */
  failures: { type: Array, default: () => [] },
})

const emit = defineEmits(['open-doc', 'retry-history'])

const sectorPerformance = computed(() => aggregateSectors(props.history))

const showFailed = ref(false)
const incomplete = computed(() => props.failedDates.length > 0)
watch(() => props.failedDates, () => { showFailed.value = false })

/** 某天失败的文件与原因；缺失（索引标记存在但 404/HTML 回退）与坏 JSON/5xx 都列出 */
function failuresFor(date) {
  const list = (props.failures || []).filter(item => item.date === date)
  if (!list.length) return ['文件未能取回']
  const seen = new Set()
  const out = []
  for (const item of list) {
    const label = `${item.file === 'evening' ? '晚报' : '早报'}：${item.reason}`
    if (!seen.has(label)) { seen.add(label); out.push(label) }
  }
  return out
}

/* ── 行点击：有完整盘前计划正文的行才提供原生按钮，其余行无按钮语义、不可聚焦 ── */
function isOpenable(row) {
  return Boolean(row && typeof row.fullReport === 'string' && row.fullReport.trim() !== '')
}
function openDoc(row) {
  if (!isOpenable(row)) return
  emit('open-doc', { rawMarkdown: row.fullReport, date: row.date })
}

/* ── 表格行 ────────────────────────────── */
const rows = computed(() =>
  (props.history || []).filter(item => item && item.date).map(item => ({
    ...item,
    _openable: isOpenable(item),
    _sentiment: item.sentimentDetail?.available === false
      ? '无法判断'
      : (item.sentiment ? sentimentLabel(item.sentiment) : '—'),
    _summary: (item.summary || '').length > 40
      ? item.summary.slice(0, 40) + '...'
      : (item.summary || ''),
    _bullish: (item.bullishDirections || []).slice(0, 3),
    _bearish: (item.bearishDirections || []).slice(0, 3),
    _after: item.afterHoursSummary
      ? (item.afterHoursSummary.length > 40
        ? item.afterHoursSummary.slice(0, 40) + '...'
        : item.afterHoursSummary)
      : null
  }))
)

function resentimentClass(row) {
  // 无法判断 / 缺失的情绪不再套用"中性"色
  if (row.sentimentDetail?.available === false || !row.sentiment) return ''
  return sentimentTextClass(row.sentiment)
}

/* ═══════════════════════════════════════════
   环形图：近 N 个复盘日评级分布
   分类：准确命中 / 小幅偏差 / 明显偏差
   窗口选取与分类计数和 Markdown 导出共用 review.js 的 hitStats()
   无有效样本时由 pieTotal === 0 控制显示空态，不显示 0.0%
   ═══════════════════════════════════════════ */
const stats = computed(() => hitStats(props.history))
const pieTotal = computed(() => stats.value.total)

/* ── 副标题：与环形图同一窗口（最近 N 个有效复盘日）── */
const windowLabel = computed(() => {
  const rows = stats.value.window
  if (!rows.length) return '暂无有效复盘日'
  return `${rows[rows.length - 1].date} — ${rows[0].date} · 共 ${rows.length} 个复盘日`
})

const pieStats = computed(() => {
  const {accurate, partial, deviation, total} = stats.value
  const counts = [accurate, partial, deviation]
  return REVIEW_CATEGORIES.map((label, i) => ({
    label,
    count: counts[i],
    pct: (counts[i] / (total || 1)) * 100,
    color: hitResultColor(label),
  }))
})

const accuratePct = computed(() => stats.value.accuratePct.toFixed(1))

// 环形图 stroke-dasharray 方式：周长 = 2*PI*70 ≈ 440
const DONUT_CIRCUMFERENCE = 2 * Math.PI * 70

const donutSegments = computed(() => {
  const stats = pieStats.value
  let cumulative = 0
  return stats.filter(seg => seg.count > 0).map(seg => {
    const fraction = seg.count / pieTotal.value
    const dashLen = fraction * DONUT_CIRCUMFERENCE
    const gapLen = DONUT_CIRCUMFERENCE - dashLen
    const dashOffset = -cumulative * DONUT_CIRCUMFERENCE
    cumulative += fraction

    return {
      label: seg.label,
      color: seg.color,
      dashArray: `${dashLen.toFixed(2)} ${gapLen.toFixed(2)}`,
      dashOffset: dashOffset.toFixed(2)
    }
  })
})

</script>

<style scoped>
.table-row-clickable {
  transition: background-color 0.15s ease;
}
.table-row-clickable:hover { background-color: rgba(127,176,255,0.06); }
/* 日期单元格里的原生按钮：外观沿用表格文字，焦点可见 */
.table-row-open {
  padding: 0;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--blue-light);
  text-align: left;
  background: none;
  border: 0;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
  font-variant-numeric: tabular-nums;
}
.table-row-open:hover { color: var(--text-primary); }
.table-row-open:focus-visible {
  outline: 2px solid rgba(127,176,255,0.55);
  outline-offset: 2px;
  border-radius: 4px;
}
</style>
