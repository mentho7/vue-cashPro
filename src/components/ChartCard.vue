<template>
  <div class="chart-card chart-echarts">
    <div class="chart-card-header">
      <div class="chart-title">{{ title }}</div>
      <div class="chart-subtitle">{{ subtitle }}</div>
    </div>

    <!-- 图表容器：ECharts 挂载点 -->
    <div v-show="state === 'ready'" ref="hostEl" class="echarts-host" :style="{ height: height + 'px' }"></div>

    <!-- 加载中 -->
    <div v-if="state === 'loading'" class="echarts-placeholder" :style="{ height: height + 'px' }">
      <div class="echarts-loading"></div>
      <span>图表加载中...</span>
    </div>

    <!-- 数据不足 -->
    <EmptyState
      v-else-if="state === 'empty'"
      :hint="emptyHint"
      :title="emptyTitle"
      variant="block"
    />

    <!-- 绘制失败或图表库加载失败：降级提示，数据本身不受影响 -->
    <EmptyState
      v-else-if="state === 'error'"
      hint="图表暂时无法绘制或组件未能加载，请检查网络后重试。数据本身不受影响。"
      title="图表暂时无法显示"
      tone="warn"
      variant="block"
    />
  </div>
</template>

<script setup>
import {onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue'
import EmptyState from './EmptyState.vue'

const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  /** 图表高度（px） */
  height: { type: Number, default: 280 },
  /** 数据是否充足：false 时显示空态而不是空图表 */
  hasData: { type: Boolean, default: true },
  emptyTitle: { type: String, default: '暂无图表数据' },
  emptyHint: { type: String, default: '需要至少 2 个交易日的数据才能绘制趋势。' },
  /**
   * 生成 ECharts option 的纯函数：(echarts) => option。
   * 必须读取响应式数据，ChartCard 才能感知同长度序列的原位替换并重绘。
   */
  buildOption: { type: Function, required: true },
})

const hostEl = ref(null)
const state = ref('loading')      // loading | ready | empty | error
const chart = shallowRef(null)
const echartsRef = shallowRef(null)

let resizeObserver = null
let disposed = false
/** 每次数据/状态变化递增；异步步骤结束后只有最新版本可以写图表与状态 */
let renderVersion = 0

/* ECharts 懒加载：拆成独立 chunk，首屏不下载图表库 */
let echartsPromise = null
function ensureEcharts() {
  if (!echartsPromise) {
    echartsPromise = import('../utils/echartsSetup.js')
      .then(mod => mod.echarts)
      .catch(err => {
        echartsPromise = null
        throw err
      })
  }
  return echartsPromise
}

async function render() {
  const version = ++renderVersion
  if (disposed) return

  if (!props.hasData) {
    state.value = 'empty'
    return
  }

  state.value = chart.value ? 'ready' : 'loading'

  let echarts
  try {
    echarts = await ensureEcharts()
  } catch (err) {
    console.error('[CashPro] 图表库加载失败:', err)
    if (version === renderVersion && !disposed) state.value = 'error'
    return
  }
  // 加载图表库期间数据可能已被清空或更新：过期任务不再继续
  if (disposed || version !== renderVersion) return
  if (!props.hasData) {
    state.value = 'empty'
    return
  }

  echartsRef.value = echarts
  state.value = 'ready'

  // 等 v-show 生效后再初始化，容器才有尺寸
  await new Promise(r => requestAnimationFrame(r))
  if (disposed || version !== renderVersion) return
  if (!props.hasData) {
    state.value = 'empty'
    return
  }
  if (!hostEl.value) return

  try {
    if (!chart.value) {
      chart.value = echarts.init(hostEl.value, null, {renderer: 'canvas'})
      observeResize()
    }
    chart.value.setOption(props.buildOption(echarts), true)
  } catch (err) {
    console.error('[CashPro] 图表配置错误:', err)
    state.value = 'error'
  }
}

function observeResize() {
  if (!hostEl.value || typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(() => {
    // 空态期间容器隐藏，恢复可见时补一次尺寸同步
    chart.value?.resize()
  })
  resizeObserver.observe(hostEl.value)
}

onMounted(render)

// buildOption 在模板里传的是普通函数引用：这里在每次渲染后以追踪模式调用它，
// 函数内部读取的响应式依赖（history/latest）都会成为本 watcher 的依赖，
// 因此新版数据替换成同长度的新序列（含快速清空）都会触发重绘。
// 用 post 队列等数据已提交、图表库已加载后再读 option。
watch(
  () => props.buildOption(null),
  () => { render() },
  {flush: 'post'}
)

onBeforeUnmount(() => {
  disposed = true
  renderVersion++
  resizeObserver?.disconnect()
  resizeObserver = null
  chart.value?.dispose()
  chart.value = null
})
</script>
