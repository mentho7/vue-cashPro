<template>
  <section id="review" class="section">
    <div class="section-header">
      <div class="section-tag">
        <div class="section-tag-line"></div>
        <span class="section-tag-label">市场复盘与命中验证</span>
      </div>
      <h2 class="section-title">{{ data.date }} 复盘报告</h2>
      <p class="section-sub">全面复盘上一日 A 股走势，结合预测方向验证命中结果，提炼盘后关键总结。</p>
    </div>

    <div class="review-grid-triple">
      <div class="review-card-triple">
        <div class="review-card-triple-top accent-blue"></div>
        <div class="review-card-triple-icon icon-blue">走势</div>
        <h3 class="review-card-triple-title">市场走势回顾</h3>
        <p v-if="data.summary" class="review-card-triple-text">{{ data.summary }}</p>
        <EmptyState v-else hint="今日盘前摘要尚未生成" title="暂无走势回顾" variant="block" />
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
          <p class="review-card-triple-text">{{ hitDesc(data.hitResult) }}</p>
        </template>
        <EmptyState v-else hint="盘后数据尚未更新" title="暂无命中结果" variant="block" />
      </div>

      <div class="review-card-triple">
        <div class="review-card-triple-top accent-green"></div>
        <div class="review-card-triple-icon icon-green">综合</div>
        <h3 class="review-card-triple-title">综合要点提炼</h3>
        <p v-if="data.afterHoursSummary" class="review-card-triple-text">{{ data.afterHoursSummary }}</p>
        <EmptyState v-else hint="盘后数据尚未更新" title="暂无综合要点" variant="block" />
      </div>
    </div>

    <!-- 复盘量化评分（v2.9.0）：显式 score 优先，缺失时按命中结果折算 -->
    <ScoreCard :data="data" :history="history" />
  </section>
</template>

<script setup>
import {hitResultClass, hitResultDescription, hitResultLabel} from '../utils/dataLoader.js'
import EmptyState from './EmptyState.vue'
import ScoreCard from './ScoreCard.vue'

defineProps({
  data: { type: Object, required: true },
  history: { type: Array, default: () => [] },
})

function hitIcon(r) {
  const m = { '准确命中': '✓', '小幅偏差': '≈', '明显偏差': '✗' }
  return m[r] || '—'
}

function hitDesc(r) {
  return hitResultDescription(r)
}
</script>
