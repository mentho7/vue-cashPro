<template>
  <div class="page">
    <NavBar />

    <!-- 交易观点 -->
    <section id="prediction" class="dashboard-anchor" tabindex="-1" aria-label="交易观点">
      <SectionBoundary
        :empty-hint="predictionBoundary.hint"
        :empty-title="predictionBoundary.title"
        :error-hint="todayError || '请检查网络后重试。'"
        :retry-text="predictionBoundary.retry"
        :state="predictionBoundary.state"
        :sub="heroSub"
        :title="todayLabel + '交易观点'"
        :variant="'prediction'"
        tag="当日交易观点预测"
        @retry="retryToday"
      >
        <PredictionCard
          :availability="availability"
          :data="latest"
          :entry-enabled="Boolean(latest && latest.hasMorning && latest.fullReport && latest.fullReport.trim())"
          :history="history"
          @open-doc="openTodayDoc('fullReport')"
        />
      </SectionBoundary>
    </section>

    <!-- 板块研究评级 -->
    <section id="ranking" class="dashboard-anchor" aria-label="板块研究评级">
      <SectionBoundary
        :empty-hint="rankingBoundary.hint"
        :empty-title="rankingBoundary.title"
        :error-hint="todayError || '请检查网络后重试。'"
        :retry-text="rankingBoundary.retry"
        :state="rankingBoundary.state"
        :sub="'按当日重要消息、受益程度和量价表现综合排序。'"
        :title="todayLabel + '板块研究评级'"
        :variant="'ranking'"
        tag="板块研究评级"
        @retry="retryToday"
      >
        <RankingCard :data="latest" />
      </SectionBoundary>
    </section>

    <!-- 全板块预判矩阵 -->
    <section id="sectors" class="dashboard-anchor" aria-label="全板块预判矩阵">
      <SectionBoundary
        v-if="!deferDetails"
        :empty-hint="sectorsBoundary.hint"
        :empty-title="sectorsBoundary.title"
        :error-hint="todayError || '请检查网络后重试。'"
        :retry-text="sectorsBoundary.retry"
        :state="sectorsBoundary.state"
        :sub="'覆盖板块清单全部 89 个板块：昨日涨跌幅、盘前预判、预判依据、尾盘结果与命中判定逐条对照。'"
        :title="todayLabel + '板块预判矩阵'"
        :variant="'sectors'"
        tag="全板块预判与命中验证"
        @retry="retryToday"
      >
        <SectorForecastTable :data="latest" />
      </SectionBoundary>
    </section>

    <!-- 市场复盘 -->
    <section id="review" class="dashboard-anchor" aria-label="市场复盘">
      <SectionBoundary
        v-if="!deferDetails"
        :empty-hint="reviewBoundary.hint"
        :empty-title="reviewBoundary.title"
        :error-hint="todayError || '请检查网络后重试。'"
        :retry-text="reviewBoundary.retry"
        :state="reviewBoundary.state"
        :sub="'复盘当日 A 股走势，结合预测方向验证命中结果，提炼盘后关键总结。'"
        :title="todayLabel + '复盘报告'"
        :variant="'review'"
        tag="市场复盘与命中验证"
        @retry="retryToday"
      >
        <DailyReview
          :availability="availability"
          :data="latest"
          :entry-enabled="Boolean(latest && latest.hasEvening && latest.fullReview && latest.fullReview.trim())"
          :history="history"
          @open-review="openTodayDoc('fullReview')"
        />
      </SectionBoundary>
    </section>

    <!-- 历史记录：独立错误状态，事件优先取今日晚报 -->
    <section id="history" class="dashboard-anchor" aria-label="历史预测成功率">
    <!-- 全部失败 / 少量失败 / 确实无报：边界内保留历史区标题，并在空态层给出失败提示与重试 -->
    <SectionBoundary
      v-if="!deferDetails"
      :empty-hint="historyEmptyHint"
      :empty-title="historyEmptyTitle"
      :error-hint="historyError || '历史请求失败，请检查网络后重试；上方今日区块不受影响。'"
      :retry-text="'重新加载历史数据'"
      :state="historyState"
      :sub="'基于真实行情回溯验证，准确与偏差全部透明可查，绝不含糊。'"
      :title="'历史预测成功率'"
      :variant="'history'"
      tag="历史记录"
      @retry="retryHistory"
    >
      <HistoryTable
        :failed-dates="failedDates"
        :failures="historyFailures"
        :history="history"
        @open-doc="openRowDoc"
        @retry-history="retryHistory"
      >
        <template #timeline>
          <MarketEventTimeline :countdowns="countdowns" :events="timeline.events" :event-meta="timeline.eventMeta" :today="serverDate" />
        </template>
      </HistoryTable>
    </SectionBoundary>
    <div v-if="!deferDetails && historyState !== 'ready' && (countdowns.length || timeline.events.length || timeline.eventMeta.dropped)"
         class="section dashboard-timeline">
      <MarketEventTimeline :countdowns="countdowns" :events="timeline.events" :event-meta="timeline.eventMeta" :today="serverDate" />
    </div>
    </section>

    <FooterSection v-if="!deferDetails" />

    <!-- 报告组件加载失败提示（极少数弱网情况） -->
    <div v-if="docError" class="doc-error-toast" role="alert">
      <span>{{ docError }}</span>
      <button aria-label="关闭提示" type="button" @click="docError = ''">&times;</button>
    </div>

    <!-- DocModal 按需加载：首次打开报告时才拉取组件 chunk，不进首屏包 -->
    <component
      :is="DocModalComp"
      v-if="DocModalComp"
      :raw-markdown="docMarkdown"
      :show="showModal"
      @close="showModal = false"
    />
  </div>
</template>

<script setup>
import {computed, onMounted, onUnmounted, ref, shallowRef, watch} from 'vue'
import {
  getCachedToday, getClockEpoch, loadHistory, loadMorningCalendar, loadToday, revalidateServerDate, resetHistory,
} from './utils/dataLoader.js'
import {buildEventsReport, countdownView} from './utils/reports.js'
import NavBar from './components/NavBar.vue'
import DailyReview from './components/DailyReview.vue'
import PredictionCard from './components/PredictionCard.vue'
import RankingCard from './components/RankingCard.vue'
import SectorForecastTable from './components/SectorForecastTable.vue'
import HistoryTable from './components/HistoryTable.vue'
import MarketEventTimeline from './components/MarketEventTimeline.vue'
import FooterSection from './components/Footer.vue'
import SectionBoundary from './components/SectionBoundary.vue'

defineProps({deferDetails: Boolean})

/* ── DocModal 懒加载 ──────────────────────
 * 弹窗内含手写 Markdown 渲染器，只在用户点击报告时才需要。
 * 用动态 import 拆成独立 chunk，首屏 JS 完全不含这部分代码。
 */
const DocModalComp = shallowRef(null)
let docModalLoading = null

/** 首次打开前加载 chunk；并发点击只触发一次请求 */
function ensureDocModal() {
  if (DocModalComp.value) return Promise.resolve()
  if (!docModalLoading) {
    docModalLoading = import('./components/DocModal.vue')
      .then(mod => { DocModalComp.value = mod.default })
      .catch(err => {
        // 加载失败不缓存，下次点击可重试
        docModalLoading = null
        throw err
      })
  }
  return docModalLoading
}

/* ── 今日链：morning + evening，2 个请求 ── */
const latest = ref(null)
const availability = ref({morning: {kind: 'pending'}, evening: {kind: 'pending'}})
const todayState = ref('loading')   // loading | ready | empty | error
const todayError = ref('')
const todayBusy = ref(true)
const todayEvening = shallowRef(null)

/* ── 历史链：30 天回溯，独立状态 ── */
const history = ref([])
const historyResult = shallowRef(null)
const timeline = computed(() => {
  if (historyResult.value) return historyResult.value.eventsForEvening(todayEvening.value)
  const {events, ...eventMeta} = buildEventsReport(todayEvening.value)
  return {events, eventMeta}
})
const historyState = ref('loading')
const failedDates = ref([])
const historyFailures = ref([])
const singleSidedDates = ref([])

const historyError = ref('')

const showModal = ref(false)
const docMarkdown = ref('')
const docError = ref('')

/* ── 日期位：取服务器日期，与数据文件按同一时钟对齐 ──
 * 服务器日期到达前标题只留区块名，不显示「今日」这类占位词。
 */
const serverDate = ref('')
const supplementalCalendar = shallowRef(null)
const morningCalendar = computed(() => latest.value?.keyEvents ? latest.value : historyResult.value?.calendar)
const countdowns = computed(() => countdownView(morningCalendar.value ?? supplementalCalendar.value, serverDate.value))

watch([todayBusy, historyState, morningCalendar, serverDate], async ([busy, state, calendar, date]) => {
  if (!date || busy || state === 'loading' || calendar || supplementalCalendar.value?.date === date) return
  try {
    const result = await loadMorningCalendar()
    if (date === serverDate.value) supplementalCalendar.value = result
  } catch (error) {
    console.warn('[CashPro] 晨报补充日历读取失败', error.message)
  }
})

const todayLabel = computed(() => (serverDate.value ? `${serverDate.value} ` : ''))
const heroSub = computed(() => {
  if (todayState.value === 'ready') return '基于散户情绪与板块资金流向，洞察多空方向。'
  if (todayState.value === 'loading') return '正在加载今日盘前观点，各区块将独立呈现。'
  return '今日盘前数据尚未就绪，可先查看下方历史记录。'
})

/* ── 今日四区的空态：早报缺失影响观点/评级/矩阵，晚报缺失只影响复盘 ── */
const MISSING_TODAY = '今日盘前数据尚未生成，通常在盘前 08:00 前完成。'
const MISSING_MORNING = '今日早报（morning）尚未生成，该区块将在早报到达后自动出现。'
const MISSING_EVENING = '今日晚报（evening）尚未生成，盘后复盘将在晚报到达后自动出现。'

const isSideMissing = side => availability.value[side]?.kind === 'missing'
/** 该侧没有可用数据：未生成（404/HTML 回退）或请求失败（5xx/超时/坏 JSON）都算，只是文案不同 */
const isSideUnavailable = side => ['missing', 'error'].includes(availability.value[side]?.kind)
/** 某侧的不可用原因文案：未生成与加载失败分开说，避免把 5xx 说成"尚未生成" */
function sideReason(side, missingText, errorText) {
  const kind = availability.value[side]?.kind
  if (kind === 'error') {
    const reason = availability.value[side]?.reason
    return reason ? `${errorText}（${reason}）` : errorText
  }
  return missingText
}

/** 复盘区三小卡是否全部无内容（晚报缺失或晚报里确实没有复盘字段） */
const reviewHasContent = computed(() => {
  const d = latest.value
  if (!d || !d.hasEvening) return false
  return Boolean(d.hitResult || d.afterHoursSummary || d.marketReview || d.fullReview
    || d.score != null || d.scoreDetail || (d.hitStatistics && Object.keys(d.hitStatistics).length))
})

const predictionBoundary = computed(() => {
  if (todayState.value === 'loading') return {state: 'loading'}
  if (todayState.value === 'error') return {state: 'error', title: '数据加载失败', hint: todayError.value || '请检查网络后重试。', retry: '重新加载今日数据'}
  if (isSideMissing('morning')) return {state: 'empty', title: '今日早报尚未生成', hint: MISSING_MORNING, retry: '重新加载今日数据'}
  return {state: 'ready'}
})
const rankingBoundary = computed(() => {
  if (todayState.value === 'loading') return {state: 'loading'}
  if (todayState.value === 'error') return {state: 'error', title: '数据加载失败', hint: todayError.value || '请检查网络后重试。', retry: '重新加载今日数据'}
  if (isSideMissing('morning')) return {state: 'empty', title: '今日板块评级尚未生成', hint: MISSING_MORNING, retry: '重新加载今日数据'}
  return {state: 'ready'}
})
const sectorsBoundary = computed(() => {
  if (todayState.value === 'loading') return {state: 'loading'}
  if (todayState.value === 'error') return {state: 'error', title: '数据加载失败', hint: todayError.value || '请检查网络后重试。', retry: '重新加载今日数据'}
  if (isSideMissing('morning')) return {state: 'empty', title: '今日板块预判尚未生成', hint: MISSING_MORNING, retry: '重新加载今日数据'}
  return {state: 'ready'}
})
const reviewBoundary = computed(() => {
  if (todayState.value === 'loading') return {state: 'loading'}
  if (todayState.value === 'error') return {state: 'error', title: '数据加载失败', hint: todayError.value || '请检查网络后重试。', retry: '重新加载今日数据'}
  if (!reviewHasContent.value) {
    if (isSideMissing('evening')) return {state: 'empty', title: '今日晚报尚未生成', hint: MISSING_EVENING, retry: '重新加载今日数据'}
    if (isSideUnavailable('evening')) {
      return {state: 'empty', title: '今日晚报加载失败', hint: sideReason('evening', '', '今日晚报请求失败'), retry: '重新加载今日数据'}
    }
    return {state: 'empty', title: '今日复盘尚未生成', hint: '今日晚报未包含可用的复盘字段，暂无可展示内容。', retry: '重新加载今日数据'}
  }
  return {state: 'ready'}
})

/* 历史区：无完整行时区分「确实无报」「全部失败」「少量失败」三种空态 */
const historyEmptyTitle = computed(() => {
  if (historyFailures.value.length) return '历史数据暂未完整取回'
  if (singleSidedDates.value.length) return '暂无完整的历史行'
  return '暂无可回溯的历史数据'
})
const historyEmptyHint = computed(() => {
  const failed = historyFailures.value
  if (failed.length) {
    const dates = failedDates.value.join('、')
    const first = failed[0]
    const label = `${first.file === 'evening' ? '晚报' : '早报'}：${first.reason}`
    return `索引承诺存在的 ${failedDates.value.length} 个日期（${dates}）未能取回，例如 ${first.date} ${label}。请重试或检查对应文件。`
  }
  if (singleSidedDates.value.length) {
    return `${singleSidedDates.value.join('、')} 只有早报或晚报中的一份，早晚报齐全后才计入历史表。`
  }
  return '服务器上还没有可回溯的完整历史 JSON（需早晚报齐全），等首份历史数据生成后自动出现。'
})

/* ── 今日链加载 ── */
let todayToken = 0
let historyToken = 0

function showToday(res) {
  latest.value = res.latest
  todayEvening.value = res.evening
  availability.value = res.availability
  todayState.value = 'ready'
}

async function loadTodayChain(refresh) {
  const token = ++todayToken
  const epoch = getClockEpoch()
  todayBusy.value = true
  if (!latest.value) todayState.value = 'loading'
  todayError.value = ''
  try {
    const res = await loadToday({refresh})
    // 跨日换代或已发起新一轮请求：丢弃旧响应
    if (token !== todayToken || epoch !== getClockEpoch()) return
    showToday(res)
  } catch (err) {
    if (token !== todayToken || epoch !== getClockEpoch()) return
    latest.value = null
    todayEvening.value = null
    const failedSide = err.side || 'both'
    availability.value = {
      morning: failedSide === 'evening' ? {kind: 'pending'} : {kind: 'error', reason: err.message},
      evening: failedSide === 'morning' ? {kind: 'pending'} : {kind: 'error', reason: err.message},
    }
    if (err.code === 'EMPTY_TODAY') {
      availability.value = {
        morning: {kind: 'missing', reason: 'HTTP 404'},
        evening: {kind: 'missing', reason: 'HTTP 404'},
      }
      todayState.value = 'empty'
    } else {
      todayState.value = 'error'
      todayError.value = err.message || '今日数据加载失败'
    }
  } finally {
    if (token === todayToken && epoch === getClockEpoch()) todayBusy.value = false
  }
}

/* ── 历史链加载 ── */
async function loadHistoryChain() {
  const token = ++historyToken
  const epoch = getClockEpoch()
  historyState.value = 'loading'
  historyError.value = ''
  try {
    const res = await loadHistory()
    if (token !== historyToken || epoch !== getClockEpoch()) return
    history.value = res.history
    historyResult.value = res
    failedDates.value = res.failedDates || []
    historyFailures.value = res.failures || []
    singleSidedDates.value = res.singleSidedDates || []
    historyState.value = res.history.length ? 'ready' : 'empty'
  } catch (err) {
    if (token !== historyToken || epoch !== getClockEpoch()) return
    history.value = []
    historyResult.value = null
    failedDates.value = []
    historyFailures.value = []
    singleSidedDates.value = []
    historyState.value = 'error'
    historyError.value = err.message || '历史数据加载失败'
  }
}

function retryToday() {
  if (!todayBusy.value) loadTodayChain('missing')
}

function retryHistory() {
  if (historyState.value === 'loading') return
  resetHistory()
  loadHistoryChain()
}

/* ── 跨日校准与同日显式刷新 ──────────────────
 * 页面恢复可见（切回标签页、从后台返回）时重新取一次 HEAD：
 *   - 跨了北京时间午夜：换代，两条链都清空重拉，旧响应凭 epoch 丢弃；
 *   - 同一天：只做轻量校准，不打扰已加载的数据；用户点重试/刷新才显式重拉。
 */
async function refreshIfDayChanged() {
  const res = await revalidateServerDate()
  if (!mounted) return
  const displayedDate = serverDate.value
  serverDate.value = res.date
  if (!displayedDate || res.date === displayedDate) return
  // 旧链已换代：清空展示后按新的服务器日期重新拉取
  latest.value = null
  todayEvening.value = null
  availability.value = {morning: {kind: 'pending'}, evening: {kind: 'pending'}}
  history.value = []
  historyResult.value = null
  failedDates.value = []
  historyFailures.value = []
  singleSidedDates.value = []
  if (docEpoch !== res.date) closeDoc()
  loadTodayChain()
  loadHistoryChain()
}

function onVisibility() {
  if (document.visibilityState === 'visible') refreshIfDayChanged()
}

/* ── 报告弹窗：先清正文，正文缺失不打开 ──── */
let docEpoch = ''
let docRequestId = 0

function closeDoc() {
  showModal.value = false
  docMarkdown.value = ''
}

/**
 * 打开今日报告。切换报告/重开时先清空旧正文；正文缺失或对应报告未到达时不打开。
 */
async function openTodayDoc(field) {
  const data = latest.value
  const md = data ? data[field] : ''
  const ready = data && (field === 'fullReport' ? data.hasMorning : data.hasEvening)
  const requestId = ++docRequestId
  docMarkdown.value = ''
  if (!ready || typeof md !== 'string' || !md.trim()) return
  const epoch = serverDate.value
  try {
    await ensureDocModal()
    // 加载 chunk 期间日期换代或又打开了别的报告：丢弃这次结果
    if (requestId !== docRequestId || epoch !== serverDate.value) return
    docMarkdown.value = md
    docEpoch = epoch
    showModal.value = true
  } catch (err) {
    console.error('[CashPro] 报告组件加载失败:', err)
    docError.value = '报告组件加载失败，请检查网络后重试'
    showModal.value = false
  }
}

/* ── 表格行点击：payload 来自 HistoryTable ── */
async function openRowDoc(payload) {
  if (!payload || typeof payload.rawMarkdown !== 'string' || !payload.rawMarkdown.trim()) return
  const requestId = ++docRequestId
  docMarkdown.value = ''
  try {
    await ensureDocModal()
    if (requestId !== docRequestId) return
    docMarkdown.value = payload.rawMarkdown
    docEpoch = serverDate.value
    showModal.value = true
  } catch (err) {
    console.error('[CashPro] 报告组件加载失败:', err)
    docError.value = '报告组件加载失败，请检查网络后重试'
    showModal.value = false
  }
}

let midnightTimer
function scheduleMidnightRefresh() {
  const dayMs = 86400000
  const elapsed = (Date.now() + 8 * 3600000) % dayMs
  midnightTimer = window.setTimeout(() => {
    if (!mounted) return
    refreshIfDayChanged()
    scheduleMidnightRefresh()
  }, dayMs - elapsed + 1000)
}

let mounted = false
onMounted(() => {
  mounted = true
  scheduleMidnightRefresh()
  // 每次进入看板先校准一次服务器日期（从首页返回时模块时钟可能是旧的）。
  // 首次进入 changed=false；跨日返回时缓存已换代，再同时启动两条链。
  revalidateServerDate().then(res => {
    if (!mounted) return
    serverDate.value = res.date
    if (res.changed) {
      latest.value = null
      availability.value = {morning: {kind: 'pending'}, evening: {kind: 'pending'}}
      closeDoc()
    }
    // 日期校准后先展示缓存，补取缺失的早报或晚报时保留已有内容。
    const cached = getCachedToday()
    if (cached) showToday(cached)
    loadTodayChain('missing')
    loadHistoryChain()
  })
  document.addEventListener('visibilitychange', onVisibility)
})

onUnmounted(() => {
  mounted = false
  window.clearTimeout(midnightTimer)
  todayToken++
  historyToken++
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>
