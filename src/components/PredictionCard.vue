<template>
  <section class="section">
    <div class="section-header">
      <div class="section-tag">
        <div class="section-tag-line"></div>
        <span class="section-tag-label">当日交易观点预测</span>
      </div>
      <h2 class="section-title">{{ data.date }} 交易观点</h2>
      <p class="section-sub">基于散户情绪与板块资金流向，洞察多空方向。</p>
    </div>

    <!-- 原生 button 承担键盘操作（Enter / 空格 / Tab）；正文缺失时禁用，不打开空弹窗 -->
    <button
      :aria-label="entryEnabled ? '查看完整盘前计划' : '暂无完整盘前计划'"
      :class="['card', 'pred-card', {'card-clickable': entryEnabled, 'pred-card-disabled': !entryEnabled}]"
      :disabled="!entryEnabled"
      :title="entryEnabled ? '点击查看当日完整盘前计划' : '当日盘前计划正文尚未生成'"
      type="button"
      @click="$emit('open-doc')"
    >
      <div class="pred-grid">
        <!-- 散户情绪 -->
        <div class="pred-block">
          <span class="pred-block-label">散户情绪</span>
          <div v-if="hasMorning" :class="sentimentClass(data.sentiment)" class="sentiment-indicator">
            <span class="sentiment-icon">{{ sentimentIcon(data.sentiment) }}</span>
            <span class="sentiment-text">{{ data.sentimentDetail?.available === false ? '无法判断' : sentimentLabel(data.sentiment) }}</span>
          </div>
          <EmptyState v-else title="暂无" variant="tag" />
        </div>

        <!-- 利好方向 -->
        <div class="pred-block">
          <span class="pred-block-label">利好方向</span>
          <div class="dir-tags">
            <span v-for="dir in data.bullishDirections" :key="dir" class="dir-tag dir-tag-bullish">{{ dir }}</span>
            <EmptyState v-if="!data.bullishDirections?.length" :title="hasMorning ? '暂无' : '—'" variant="tag" />
          </div>
        </div>

        <!-- 利空方向 -->
        <div class="pred-block">
          <span class="pred-block-label">利空方向</span>
          <div class="dir-tags">
            <span v-for="dir in data.bearishDirections" :key="dir" class="dir-tag dir-tag-bearish">{{ dir }}</span>
            <EmptyState v-if="!data.bearishDirections?.length" :title="hasMorning ? '暂无' : '—'" variant="tag" />
          </div>
        </div>
      </div>

      <small v-if="data.legacyBullishSectors">旧版方向按板块多空分布归纳</small>

      <!-- 总结原文 -->
      <div class="pred-summary">
        <span class="pred-summary-label">观点摘要</span>
        <p v-if="data.summary" class="pred-summary-text">{{ data.summary }}</p>
        <EmptyState v-else hint="今日盘前摘要尚未生成" title="暂无观点摘要" variant="block" />
      </div>

      <!-- 点击提示 -->
      <div class="card-click-hint">
        <svg aria-hidden="true" class="hint-icon" fill="none" viewBox="0 0 16 16">
          <path d="M8 3v8M4 8l4 4 4-4" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/>
        </svg>
        <span>{{ entryEnabled ? '点击查看完整盘前计划' : '暂无可查看的完整盘前计划' }}</span>
      </div>
    </button>

    <ReportMetadata :meta="data.morningMeta" />
    <!-- 导出与分享（v2.8.0）：纯前端生成 Markdown / 分享图 -->
    <ExportBar :history="history" :latest="data" :available="hasMorning" />

  </section>
</template>

<script setup>
import {computed} from 'vue'
import ReportMetadata from './ReportMetadata.vue'
import {sentimentClass, sentimentIcon, sentimentLabel} from '../utils/review.js'
import EmptyState from './EmptyState.vue'
import ExportBar from './ExportBar.vue'

const props = defineProps({
  data: { type: Object, required: true },
  /* 历史行：用于导出时附带命中统计 */
  history: { type: Array, default: () => [] },
  /* 是否有可打开的报告正文（由页面按早报到达 + fullReport 非空计算） */
  entryEnabled: { type: Boolean, default: false },
})
defineEmits(['open-doc'])

const hasMorning = computed(() => props.data.hasMorning !== false)
</script>
