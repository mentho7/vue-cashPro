<template>
  <div class="page">
    <NavBar />

    <!-- 首屏：不等数据，立即渲染，日期位在数据到达后自动填充 -->
    <HeroSection :data="heroData" />

    <!-- 交易观点 -->
    <SectionBoundary
      :empty-hint="'今日 morning 数据尚未生成，通常在盘前 08:00 前完成。'"
      :empty-title="'今日交易观点尚未生成'"
      :error-hint="todayError || '请检查网络后重试。'"
      :retry-text="'重新加载今日数据'"
      :state="todayState"
      :sub="heroSub"
      :title="todayLabel + '交易观点'"
      :variant="'prediction'"
      tag="当日交易观点预测"
      @retry="retryToday"
    >
      <PredictionCard :data="latest" :history="history" @open-doc="openDoc(latest.fullReport)" />
    </SectionBoundary>

    <!-- 板块研究评级 -->
    <SectionBoundary
      :empty-hint="'今日 morning 数据尚未生成，评级表将在数据到达后自动出现。'"
      :empty-title="'今日板块评级尚未生成'"
      :error-hint="todayError || '请检查网络后重试。'"
      :retry-text="'重新加载今日数据'"
      :state="todayState"
      :sub="'按研究证据强度分五档：夯 ＞ 顶级 ＞ 人上人 ＞ npc ＞ 拉完了。'"
      :title="todayLabel + '板块研究评级'"
      :variant="'ranking'"
      tag="板块研究评级"
      @retry="retryToday"
    >
      <RankingCard :data="latest" />
    </SectionBoundary>

    <!-- 全板块预判矩阵 -->
    <SectionBoundary
      :empty-hint="'今日 morning 数据尚未生成，板块预判矩阵将在数据到达后自动出现。'"
      :empty-title="'今日板块预判尚未生成'"
      :error-hint="todayError || '请检查网络后重试。'"
      :retry-text="'重新加载今日数据'"
      :state="todayState"
      :sub="'覆盖板块清单全部 89 个板块：昨日涨跌幅、盘前预判、预判依据、尾盘结果与命中判定逐条对照。'"
      :title="todayLabel + '板块预判矩阵'"
      :variant="'sectors'"
      tag="全板块预判与命中验证"
      @retry="retryToday"
    >
      <SectorForecastTable :data="latest" />
    </SectionBoundary>

    <!-- 市场复盘 -->
    <SectionBoundary
      :empty-hint="'今日 morning 数据尚未生成，复盘卡将在数据到达后自动出现。'"
      :empty-title="'今日复盘尚未生成'"
      :error-hint="todayError || '请检查网络后重试。'"
      :retry-text="'重新加载今日数据'"
      :state="todayState"
      :sub="'复盘当日 A 股走势，结合预测方向验证命中结果，提炼盘后关键总结。'"
      :title="todayLabel + '复盘报告'"
      :variant="'review'"
      tag="市场复盘与命中验证"
      @retry="retryToday"
    >
      <DailyReview :data="latest" :history="history" @open-review="openDoc(latest.fullReview)" />
    </SectionBoundary>

    <!-- 历史记录：独立加载链，不受今日数据影响 -->
    <SectionBoundary
      :empty-hint="'服务器上还没有可回溯的历史 JSON，等首份历史数据生成后自动出现。'"
      :empty-title="'暂无可回溯的历史数据'"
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
        :data="latest"
        :events="events"
        :failed-dates="failedDates"
        :history="history"
        @open-doc="openRowDoc"
        @retry-history="retryHistory"
      />
    </SectionBoundary>

    <FooterSection />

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
import {computed, onMounted, ref, shallowRef} from 'vue'
import {loadHistory, loadServerDate, loadToday, resetHistory, resetToday} from './utils/dataLoader.js'
import NavBar from './components/NavBar.vue'
import HeroSection from './components/HeroSection.vue'
import DailyReview from './components/DailyReview.vue'
import PredictionCard from './components/PredictionCard.vue'
import RankingCard from './components/RankingCard.vue'
import SectorForecastTable from './components/SectorForecastTable.vue'
import HistoryTable from './components/HistoryTable.vue'
import FooterSection from './components/Footer.vue'
import SectionBoundary from './components/SectionBoundary.vue'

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
const todayState = ref('loading')   // loading | ready | empty | error
const todayError = ref('')

/* ── 历史链：30 天回溯，独立状态 ── */
const history = ref([])
const events = ref([])
const historyState = ref('loading')
const failedDates = ref([])

const historyError = ref('')

const showModal = ref(false)
const docMarkdown = ref('')
const docError = ref('')

/* ── 日期位：取服务器日期，与数据文件按同一时钟对齐 ──
 * 服务器日期到达前标题只留区块名，不显示「今日」这类占位词。
 */
const serverDate = ref('')
const todayLabel = computed(() => (serverDate.value ? `${serverDate.value} ` : ''))
const heroData = computed(() => ({ date: serverDate.value }))
const heroSub = computed(() => {
  if (todayState.value === 'ready') return '基于散户情绪与板块资金流向，洞察多空方向。'
  if (todayState.value === 'loading') return '正在加载今日盘前观点，各区块将独立呈现。'
  return '今日盘前数据尚未就绪，可先查看下方历史记录。'
})

/* ── 今日链加载 ── */
async function loadTodayChain() {
  todayState.value = 'loading'
  todayError.value = ''
  try {
    const res = await loadToday()
    latest.value = res.latest
    todayState.value = 'ready'
  } catch (err) {
    latest.value = null
    if (err.code === 'EMPTY_TODAY') {
      todayState.value = 'empty'
    } else {
      todayState.value = 'error'
      todayError.value = err.message || '今日数据加载失败'
    }
  }
}

/* ── 历史链加载 ── */
async function loadHistoryChain() {
  historyState.value = 'loading'
  historyError.value = ''
  try {
    const res = await loadHistory()
    history.value = res.history
    events.value = res.events
    failedDates.value = res.failedDates || []
    historyState.value = res.history.length ? 'ready' : 'empty'
  } catch (err) {
    history.value = []
    events.value = []
    failedDates.value = []
    historyState.value = 'error'
    historyError.value = err.message || '历史数据加载失败'
  }
}

function retryToday() {
  // 三个今日区块共用一个状态：已在加载中时忽略重复点击，避免并发重复请求
  if (todayState.value === 'loading') return
  resetToday()
  loadTodayChain()
}

function retryHistory() {
  if (historyState.value === 'loading') return
  resetHistory()
  loadHistoryChain()
}

/* ── 打开盘前计划弹窗 ──────────────────── */
async function openDoc(md) {
  docMarkdown.value = md || ''
  try {
    await ensureDocModal()
    showModal.value = true
  } catch (err) {
    console.error('[CashPro] 报告组件加载失败:', err)
    docError.value = '报告组件加载失败，请检查网络后重试'
    showModal.value = false
  }
}

/* ── 表格行点击：payload 来自 HistoryTable ── */
function openRowDoc(payload) {
  if (payload && payload.rawMarkdown) openDoc(payload.rawMarkdown)
}

onMounted(() => {
  // 两条链并行，谁先到谁先渲染，互不阻塞
  loadServerDate().then(date => { serverDate.value = date })
  loadTodayChain()
  loadHistoryChain()
})
</script>
