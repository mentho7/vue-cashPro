<template>
  <section class="section">
    <div class="section-header">
      <div class="section-tag">
        <div class="section-tag-line"></div>
        <span class="section-tag-label">市场复盘与命中验证</span>
      </div>
      <h2 class="section-title">{{ data.date }} 复盘报告</h2>
      <p class="section-sub">复盘当日 A 股走势，结合预测方向验证命中结果，提炼盘后关键总结。</p>
    </div>

    <div v-if="indices.length || marketMetrics.length" class="cashpro-data-grid">
      <div v-for="index in indices" :key="index.code || index.name" class="card cashpro-data-item">
        <strong>{{ index.name }}</strong>
        <span>{{ percent(index.changePct) }}</span>
        <small v-if="Number.isFinite(index.close)">收盘 {{ index.close }}</small>
      </div>
      <div v-for="metric in marketMetrics" :key="metric.label" class="card cashpro-data-item">
        <strong>{{ metric.label }}</strong>
        <span>{{ metric.value }}{{ metric.unit }}</span>
      </div>
    </div>
    <div class="review-grid-triple">
      <div class="review-card-triple">
        <div class="review-card-triple-top accent-blue"></div>
        <div class="review-card-triple-icon icon-blue">走势</div>
        <h3 class="review-card-triple-title">市场走势回顾</h3>
        <p v-if="(data.marketReview || data.afterHoursSummary)" class="review-card-triple-text">{{ (data.marketReview || data.afterHoursSummary) }}</p>
        <EmptyState v-else :hint="sideEmptyHint" title="暂无走势回顾" variant="block" />
      </div>

      <div class="review-card-triple">
        <div class="review-card-triple-top accent-gold"></div>
        <div class="review-card-triple-icon icon-gold">方向</div>
        <h3 class="review-card-triple-title">方向判断验证</h3>
        <template v-if="data.hitResult">
          <div :class="hitResultClass(data.hitResult)" class="hit-badge-lg review-hit-center">
            <span class="hit-badge-icon">{{ hitIcon(data.hitResult) }}</span>
            <span class="hit-badge-text">{{ hitResultLabel(data.hitResult) }}</span>
          </div>
          <p class="review-card-triple-text">{{ data.predictionReview || hitResultDescription(data.hitResult) }}</p>
        </template>
        <EmptyState v-else :hint="sideEmptyHint" title="暂无命中结果" variant="block" />
      </div>

      <div class="review-card-triple">
        <div class="review-card-triple-top accent-green"></div>
        <div class="review-card-triple-icon icon-green">综合</div>
        <h3 class="review-card-triple-title">综合要点提炼</h3>
        <p v-if="data.afterHoursSummary" class="review-card-triple-text">{{ data.afterHoursSummary }}</p>
        <EmptyState v-else :hint="sideEmptyHint" title="暂无综合要点" variant="block" />
      </div>
    </div>

    <!-- 方向命中统计：口径来自晚报 hitStatistics，只计看涨/看跌 -->
    <div v-if="hitRows.length" class="cashpro-data-grid" aria-label="方向命中统计">
      <div v-for="row in hitRows" :key="row.label" class="card cashpro-data-item">
        <strong>{{ row.label }}</strong>
        <span>{{ row.hit }}/{{ row.total }} · {{ percent(row.rate) }}</span>
      </div>
    </div>
    <p v-if="hitRows.length" class="review-stats-source">
      方向命中统计来自晚报 hitStatistics，只计看涨、看跌方向，不含震荡与弃权；与板块预判矩阵的结算口径不同。
    </p>
    <button
      v-if="data.fullReview"
      :disabled="!reviewOpenable"
      :title="reviewOpenable ? '' : '盘后复盘正文尚未就绪'"
      class="cashpro-report-link"
      type="button"
      @click="$emit('open-review')"
    >查看完整盘后复盘</button>
    <ReportMetadata :meta="data.eveningMeta" :reference="data.morningReference" />
    <ScoreCard :data="data" :history="history" />
  </section>
</template>

<script setup>
import {computed} from 'vue'
import ReportMetadata from './ReportMetadata.vue'
import {hitIcon, hitResultClass, hitResultDescription, hitResultLabel} from '../utils/review.js'
import EmptyState from './EmptyState.vue'
import ScoreCard from './ScoreCard.vue'

const props = defineProps({
  data: { type: Object, required: true },
  history: { type: Array, default: () => [] },
  /* 是否有可打开的盘后复盘正文（由页面按晚报到达 + fullReview 非空计算） */
  entryEnabled: { type: Boolean, default: false },
})

defineEmits(['open-review'])

const reviewOpenable = computed(() => props.entryEnabled && typeof props.data.fullReview === 'string' && props.data.fullReview.trim() !== '')
/* 晚报缺失时三个小卡的空态提示改为"晚报尚未生成"，不显示"请检查"类推测 */
const sideEmptyHint = computed(() => props.data.hasEvening === false
  ? '今日晚报（evening）暂未就绪'
  : '今日晚报未提供该项内容')

const market = computed(() => props.data.marketOverview || {})
const indices = computed(() => {
  if (!Array.isArray(market.value.indices)) return []
  return market.value.indices.filter(index => index?.name && index.name.trim() !== '深证成指')
})
const marketMetrics = computed(() => [
  { label: '沪深成交额', value: market.value.turnoverYi, unit: '亿元' },
  { label: '成交额较前一日', value: market.value.turnoverChangePct, unit: '%' },
  { label: '上涨家数', value: market.value.risingCount },
  { label: '下跌家数', value: market.value.fallingCount },
  { label: '平盘家数', value: market.value.flatCount },
  { label: '涨停家数', value: market.value.limitUpCount },
  { label: '跌停家数', value: market.value.limitDownCount },
].filter(item => Number.isFinite(item.value)))

const hitRows = computed(() => {
  const stats = props.data.hitStatistics
  if (!stats) return []
  return [
    { label: '板块方向命中', hit: stats.hitCount, total: stats.predictedCount, rate: stats.hitRate },
    { label: '看涨命中', hit: stats.bullish?.hit, total: stats.bullish?.total, rate: stats.bullish?.hitRate },
    { label: '看跌命中', hit: stats.bearish?.hit, total: stats.bearish?.total, rate: stats.bearish?.hitRate },
  ].filter(row => Number.isFinite(row.hit) && row.total > 0)
})

function percent(value) {
  return Number.isFinite(value) ? value + '%' : '—'
}
</script>
