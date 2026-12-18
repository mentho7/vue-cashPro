<template>
  <div class="export-bar">
    <div class="export-bar-label">
      <svg aria-hidden="true" class="export-bar-icon" fill="none" viewBox="0 0 16 16">
        <path d="M8 11V2M4.5 5.5L8 2l3.5 3.5M2.5 11v2a1 1 0 001 1h9a1 1 0 001-1v-2"
              stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.4"/>
      </svg>
      <span>分享这份报告</span>
    </div>

    <div class="export-bar-actions">
      <button
        :aria-busy="busy"
        :disabled="busy || !exportReady"
        class="export-btn export-btn-primary"
        :title="exportReady ? '' : '今日早报尚未生成，暂无可导出的报告'"
        type="button"
        @click="exportMarkdown"
      >
        <span aria-hidden="true" class="export-btn-spinner"></span>
        <span class="export-btn-label">下载 Markdown</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import {computed, ref} from 'vue'
import {buildFullMarkdown, downloadText} from '../utils/exporter.js'

const props = defineProps({
  latest: { type: Object, default: null },
  history: { type: Array, default: () => [] },
  /** 早报是否已到达且含可用内容 */
  available: { type: Boolean, default: true },
})

const busy = ref(false)
const exportReady = computed(() => Boolean(props.available && props.latest && props.latest.hasMorning !== false))

/** loading 至少展示这么久，避免生成太快时按钮状态一闪而过 */
const MIN_BUSY_MS = 320

/**
 * 下载 Markdown：结构化摘要 + fullReport 原文。
 * fullReport 是数据里唯一完整的那份（模块 1~9 全在里面），必须原样带上。
 * 交互约定：过程只用按钮 loading 表达，不弹任何成功/失败文案。
 */
async function exportMarkdown() {
  if (!props.latest || !exportReady.value || busy.value) return

  busy.value = true
  const startedAt = Date.now()
  try {
    const md = buildFullMarkdown(props.latest, props.history)
    downloadText(`CashPro-${props.latest.date || 'report'}.md`, md)
    const elapsed = Date.now() - startedAt
    if (elapsed < MIN_BUSY_MS) {
      await new Promise((resolve) => setTimeout(resolve, MIN_BUSY_MS - elapsed))
    }
  } finally {
    busy.value = false
  }
}
</script>
