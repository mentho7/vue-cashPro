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
      <button :disabled="busy" class="export-btn" type="button" @click="exportMarkdown">
        <span class="export-btn-label">下载 Markdown</span>
      </button>
      <button :disabled="busy" class="export-btn export-btn-primary" type="button" @click="exportPoster">
        <span class="export-btn-label">{{ busy ? '生成中...' : '导出分享图' }}</span>
      </button>
    </div>

    <p v-if="message" :class="['export-message', messageOk ? 'export-ok' : 'export-fail']" role="status">
      {{ message }}
    </p>
  </div>
</template>

<script setup>
import {ref} from 'vue'
import {buildMarkdown, downloadPoster, downloadText} from '../utils/exporter.js'

const props = defineProps({
  latest: { type: Object, default: null },
  history: { type: Array, default: () => [] },
})

const busy = ref(false)
const message = ref('')
const messageOk = ref(true)

let messageTimer = null
function flash(text, ok = true) {
  message.value = text
  messageOk.value = ok
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => { message.value = '' }, 3600)
}

function exportMarkdown() {
  if (!props.latest) {
    flash('今日数据尚未加载，无法导出', false)
    return
  }
  const md = buildMarkdown(props.latest, props.history)
  const ok = downloadText(`CashPro-${props.latest.date || 'report'}.md`, md)
  flash(ok ? 'Markdown 已开始下载' : '下载失败，请重试', ok)
}

async function exportPoster() {
  if (!props.latest) {
    flash('今日数据尚未加载，无法导出', false)
    return
  }
  if (busy.value) return

  busy.value = true
  try {
    const ok = await downloadPoster(props.latest, props.history)
    flash(ok ? '分享图已开始下载' : '生成失败，请重试', ok)
  } finally {
    busy.value = false
  }
}
</script>
