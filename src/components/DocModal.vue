<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div v-if="show" class="modal-overlay" @wheel="onOverlayWheel" @click.self="close">
        <div :aria-label="title" aria-modal="true" class="modal-container" role="dialog">
          <div class="modal-header">
            <div class="modal-header-left">
              <div class="modal-header-dot"></div>
              <h3 class="modal-title">{{ title }}</h3>
            </div>
            <button ref="closeBtn" aria-label="关闭" class="modal-close" type="button" @click="close">&times;</button>
          </div>
          <div class="modal-body" tabindex="0" v-html="renderedHtml"></div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'

const props = defineProps({
  show: { type: Boolean, default: false },
  docPath: { type: String, default: '' },
  rawMarkdown: { type: String, default: '' }    // 直接传入 MD 文本（优先于 docPath）
})

const emit = defineEmits(['close'])

const rawMd = ref('')
const loading = ref(false)
const closeBtn = ref(null)

function close() { emit('close') }

function onOverlayWheel(e) {
  // 只有滚轮在可滚动的弹窗内容区内才放行，其余全部拦截
  const scrollable = e.target.closest('.modal-body')
  if (!scrollable) e.preventDefault()
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function inlineFormat(text) {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
}

function mdToHtml(md) {
  const lines = md.split('\n')
  let html = ''
  let inTable = false
  let tableRows = []
  let inCodeBlock = false
  let codeContent = []
  let inQuote = false
  let quoteLines = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // Code blocks
    if (line.startsWith('```')) {
      if (inCodeBlock) {
        html += `<pre><code>${escapeHtml(codeContent.join('\n'))}</code></pre>\n`
        codeContent = []
      }
      inCodeBlock = !inCodeBlock
      continue
    }

    if (inCodeBlock) {
      codeContent.push(line)
      continue
    }

    // Empty line
    if (line.trim() === '') {
      if (inTable) {
        html += renderTable(tableRows)
        inTable = false
        tableRows = []
      }
      if (inQuote) {
        html += `<blockquote>${inlineFormat(quoteLines.join('<br>'))}</blockquote>\n`
        inQuote = false
        quoteLines = []
      }
      continue
    }

    // Table rows
    if (line.startsWith('|')) {
      if (!inTable) inTable = true
      tableRows.push(line)
      continue
    }

    // Quote
    if (line.startsWith('> ')) {
      if (!inQuote) inQuote = true
      quoteLines.push(line.slice(2))
      continue
    }

    // If we were in a table/quote and hit non-table/non-quote, flush it
    if (inTable) {
      html += renderTable(tableRows)
      inTable = false
      tableRows = []
    }
    if (inQuote) {
      html += `<blockquote>${inlineFormat(quoteLines.join('<br>'))}</blockquote>\n`
      inQuote = false
      quoteLines = []
    }

    // Horizontal rule
    if (/^\s*---+\s*$/.test(line) || /^\s*\*\*\*+\s*$/.test(line)) {
      html += '<hr>\n'
      continue
    }

    // Headers
    if (line.startsWith('### ')) {
      html += `<h3>${inlineFormat(line.slice(4))}</h3>\n`
      continue
    }
    if (line.startsWith('## ')) {
      html += `<h2>${inlineFormat(line.slice(3))}</h2>\n`
      continue
    }
    if (line.startsWith('# ')) {
      html += `<h1>${inlineFormat(line.slice(2))}</h1>\n`
      continue
    }

    // Regular paragraph
    html += `<p>${inlineFormat(line)}</p>\n`
  }

  // Flush remaining
  if (inTable) html += renderTable(tableRows)
  if (inQuote) html += `<blockquote>${inlineFormat(quoteLines.join('<br>'))}</blockquote>\n`
  // 未闭合的代码围栏也按代码输出，避免内容静默丢失
  if (inCodeBlock && codeContent.length) {
    html += `<pre><code>${escapeHtml(codeContent.join('\n'))}</code></pre>\n`
  }

  return html
}

function renderTable(rows) {
  if (rows.length < 2) return ''
  // Filter out separator rows (|------|------|)
  const dataRows = rows.filter(r => !/^\s*\|[-\s|]+\|\s*$/.test(r))
  if (dataRows.length === 0) return ''

  let html = '<div class="md-table-wrap"><table class="md-table">\n'
  dataRows.forEach((row, idx) => {
    const cells = row.split('|').map(c => c.trim()).filter(c => c !== '')
    const tag = idx === 0 ? 'th' : 'td'
    html += '<tr>' + cells.map(c => `<${tag}>${inlineFormat(c)}</${tag}>`).join('') + '</tr>\n'
  })
  html += '</table></div>\n'
  return html
}

const title = computed(() => {
  const firstLine = (rawMd.value || '').split('\n')[0] || ''
  return firstLine.startsWith('# ') ? firstLine.slice(2).trim() : '研报'
})

const renderedHtml = computed(() => {
  if (!rawMd.value) return '<p class="modal-loading">加载中...</p>'
  return mdToHtml(rawMd.value)
})

let docLoadToken = 0

async function loadDoc() {
  const token = ++docLoadToken
  // 每次打开/切换文档先清掉旧内容，避免展示上一篇正文
  rawMd.value = ''
  if (!props.show) return

  // 优先使用直接传入的 MD 文本
  if (props.rawMarkdown) {
    if (props.rawMarkdown.trim()) rawMd.value = props.rawMarkdown
    else rawMd.value = '## 暂无正文\n\n该报告没有提供可展示的正文。'
    return
  }

  // 否则从 docPath URL 拉取
  if (!props.docPath) {
    rawMd.value = '## 暂无正文\n\n该报告没有提供可展示的正文。'
    return
  }
  loading.value = true
  try {
    const res = await fetch(props.docPath)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const text = await res.text()
    if (token !== docLoadToken) return
    rawMd.value = text.trim() ? text : '## 暂无正文\n\n该报告没有提供可展示的正文。'
  } catch (e) {
    if (token !== docLoadToken) return
    rawMd.value = `## 加载失败\n\n无法读取文档：${props.docPath}\n\n错误：${e.message}`
  } finally {
    if (token === docLoadToken) loading.value = false
  }
}

/* ── 生命周期：打开/关闭/卸载共用同一套清理，恢复原 overflow 与焦点 ── */
let savedOverflow = ''
let active = false
let restoreFocusEl = null

function onKeydown(e) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    close()
  } else if (e.key === 'Tab' && closeBtn.value) {
    // 简单焦点圈定：弹窗打开期间 Tab 不落到背景页面
    e.preventDefault()
    closeBtn.value.focus()
  }
}

function activate() {
  if (active) return
  active = true
  // 记录打开前的滚动锁与焦点，关闭后恢复
  savedOverflow = document.body.style.overflow
  restoreFocusEl = typeof document !== 'undefined' ? document.activeElement : null
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown', onKeydown)
  nextTick(() => { closeBtn.value?.focus() })
}

function deactivate() {
  if (!active) return
  active = false
  docLoadToken++
  loading.value = false
  document.body.style.overflow = savedOverflow
  document.removeEventListener('keydown', onKeydown)
  const el = restoreFocusEl
  restoreFocusEl = null
  if (el && typeof el.focus === 'function' && document.contains(el)) {
    // 打开入口已随 DOM 重建（如跨日刷新）时不再强行聚焦
    nextTick(() => { try { el.focus({preventScroll: true}) } catch { /* 忽略已移除元素 */ } })
  }
}

/* 立即执行：首次挂载时 show 已为 true 也能同步正文并加锁 */
watch(
  () => [props.show, props.rawMarkdown, props.docPath],
  ([showVal]) => {
    if (showVal) {
      activate()
      loadDoc()
    } else {
      deactivate()
    }
  },
  {immediate: true}
)

onMounted(() => {
  if (props.show) {
    activate()
    loadDoc()
  }
})

// 打开后直接通过哈希离开看板：组件会被卸载，这里统一清理滚动锁、键盘监听与焦点
onBeforeUnmount(() => {
  deactivate()
})
</script>
