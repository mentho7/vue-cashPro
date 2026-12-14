<template>
  <div v-if="score" class="score-card">
    <div class="score-main">
      <div class="score-ring" :style="{ '--ring-color': score.level.color }">
        <svg class="score-ring-svg" viewBox="0 0 120 120">
          <circle cx="60" cy="60" fill="none" r="52" stroke="rgba(255,255,255,0.07)" stroke-width="10"/>
          <circle
            :stroke="score.level.color"
            :stroke-dasharray="`${dashLen} ${CIRCUMFERENCE}`"
            class="score-ring-arc"
            cx="60" cy="60" fill="none" r="52"
            stroke-linecap="round"
            stroke-width="10"
            transform="rotate(-90 60 60)"
          />
        </svg>
        <div class="score-ring-text">
          <span class="score-value" :style="{ color: score.level.color }">{{ score.score }}</span>
          <span class="score-unit">分</span>
        </div>
      </div>

      <div class="score-meta">
        <div class="score-level" :style="{ color: score.level.color, borderColor: score.level.color }">
          {{ score.level.label }}
        </div>
        <p class="score-caption">
          {{ score.explicit ? '数据侧给出的当日预测评分' : '按命中结果折算的参考评分' }}
        </p>
        <p v-if="summary" class="score-summary">
          近期 {{ summary.count }} 个交易日均值 <b>{{ summary.avg }}</b> 分
          <span :class="['score-trend', `score-trend-${summary.trend}`]">{{ trendText }}</span>
        </p>
      </div>
    </div>

    <!-- 分项评分（数据侧提供时才展示） -->
    <div v-if="score.hasParts" class="score-parts">
      <div v-for="part in score.parts" :key="part.key" class="score-part">
        <div class="score-part-head">
          <span class="score-part-label">{{ part.label }}</span>
          <span class="score-part-value">
            {{ part.value === null ? '—' : part.value }}
          </span>
        </div>
        <div class="score-part-bar">
          <div
            :style="{ width: (part.value === null ? 0 : part.value) + '%', background: partColor(part.value) }"
            class="score-part-fill"
          ></div>
        </div>
        <p class="score-part-desc">{{ part.desc }}</p>
      </div>
    </div>
  </div>

  <EmptyState
    v-else
    hint="盘后数据尚未更新，或该日没有可用的评分信息。"
    title="暂无复盘评分"
    variant="block"
  />
</template>

<script setup>
import {computed} from 'vue'
import EmptyState from './EmptyState.vue'
import {reviewScore, scoreLevel, scoreSummary} from '../utils/dataLoader.js'

const props = defineProps({
  data: { type: Object, required: true },
  history: { type: Array, default: () => [] },
})

const score = computed(() => reviewScore(props.data))
const summary = computed(() => scoreSummary(props.history))

const CIRCUMFERENCE = 2 * Math.PI * 52
const dashLen = computed(() => {
  const s = score.value ? score.value.score : 0
  return (Math.max(0, Math.min(100, s)) / 100) * CIRCUMFERENCE
})

const trendText = computed(() => {
  const t = summary.value?.trend
  if (t === 'up') return '↑ 走强'
  if (t === 'down') return '↓ 走弱'
  return '→ 持平'
})

/** 分项条颜色沿用同一套等级色 */
function partColor(value) {
  if (value === null) return 'rgba(106,120,146,0.4)'
  const lvl = scoreLevel(value)
  return lvl ? lvl.color : 'rgba(106,120,146,0.4)'
}
</script>
