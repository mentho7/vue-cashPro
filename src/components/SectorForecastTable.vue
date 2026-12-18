<template>
  <section class="section">
    <div class="section-header">
      <div class="section-tag">
        <div class="section-tag-line"></div>
        <span class="section-tag-label">全板块预判与命中验证</span>
      </div>
      <h2 class="section-title">{{ data.date }} 板块预判矩阵</h2>
      <p class="section-sub">
        覆盖板块清单全部 {{ rows.length }} 个板块：左侧为昨日涨跌幅与盘前预判，右侧为尾盘实际涨跌与命中判定，预判与结果逐条对照。
      </p>
    </div>

    <!-- 统计条：只统计已有数据的板块，未出预判的板块不计入分母 -->
    <div aria-label="矩阵统计" class="sector-matrix-stats" role="group">
      <div class="sector-stat">
        <span class="sector-stat-label">覆盖板块</span>
        <span class="sector-stat-value">{{ stats.total }}</span>
      </div>
      <div class="sector-stat">
        <span class="sector-stat-label">已出预判</span>
        <span class="sector-stat-value">{{ stats.predicted }}</span>
      </div>
      <div class="sector-stat">
        <span class="sector-stat-label">已结算</span>
        <span class="sector-stat-value">{{ stats.settled }}</span>
      </div>
      <div class="sector-stat">
        <span class="sector-stat-label">命中 / 命中率（含震荡）</span>
        <span class="sector-stat-value">
          {{ stats.hits }}
          <span class="sector-stat-rate">{{ stats.rate === null ? '—' : stats.rate + '%' }}</span>
        </span>
      </div>
    </div>
    <p class="sector-stats-note">
      命中率 = 命中 ÷ 已结算（分母含震荡、弃权若带显式结论的板块）；只计看涨、看跌时：
      命中 {{ stats.directions.hits }} / {{ stats.directions.settled }}
      <template v-if="stats.directions.rate !== null"> · {{ stats.directions.rate }}%</template>
    </p>
    <div v-if="eveningUnavailable" class="data-notice" role="status">
      <div class="data-notice-main">
        <span aria-hidden="true" class="data-notice-icon">!</span>
        <div class="data-notice-text">
          <p class="data-notice-title">{{ eveningError ? '今日晚报加载失败' : '今日晚报尚未生成' }}</p>
          <p class="data-notice-desc">矩阵当前只显示盘前预判；「尾盘结果」与「命中判定」将在晚报可用后自动出现。<button class="data-notice-toggle" type="button" @click="$emit('retry-today')">重新加载今日数据</button></p>
        </div>
      </div>
    </div>

    <div class="sector-filters" role="group" aria-label="板块搜索与筛选">
      <div class="sector-filter-search">
        <input v-model="query" type="search" aria-label="搜索板块名称" placeholder="搜索板块名称" />
      </div>
      <label class="sector-filter-select">
        方向
        <select v-model="direction">
          <option :value="null">全部方向</option>
          <option v-for="forecast in forecastOrder.keys()" :key="forecast" :value="forecast">{{ forecast }}</option>
          <option value="">未出预判</option>
        </select>
      </label>
      <label class="sector-filter-select">
        命中
        <select v-model="hit">
          <option :value="undefined">全部状态</option>
          <option :value="true">已命中</option>
          <option :value="false">未命中</option>
          <option :value="null">未结算</option>
        </select>
      </label>
      <button class="sector-filter-clear" type="button" @click="clearFilters">清除筛选</button>
      <p class="sector-filter-count" role="status">匹配 <strong>{{ filteredRows.length }}</strong> / {{ rows.length }} 个板块</p>
    </div>

    <!-- 横向滚动容器：板块名称列 sticky 冻结，其余列随内容滚动 -->
    <div class="sector-matrix" :aria-label="`${data.date} 板块预判矩阵，可横向滚动`" tabindex="0">
      <div class="sector-matrix-head" role="row">
        <span class="sector-cell sector-cell-name sector-matrix-th" role="columnheader">板块名称</span>
        <span class="sector-cell sector-matrix-th" role="columnheader">昨日涨跌幅</span>
        <span class="sector-cell sector-matrix-th" role="columnheader">今日预判</span>
        <span class="sector-cell sector-cell-reason sector-matrix-th" role="columnheader">预判依据</span>
        <span class="sector-cell sector-matrix-th" role="columnheader">尾盘结果</span>
        <span class="sector-cell sector-matrix-th" role="columnheader">命中判定</span>
      </div>

      <div class="sector-matrix-body">
        <p v-if="!filteredRows.length" class="sector-filter-empty">没有符合条件的板块，请调整或清除筛选。</p>
        <div v-for="row in filteredRows" :key="row.name" class="sector-matrix-row" role="row">
          <span :title="`${row.name}（${row.code}）`" class="sector-cell sector-cell-name" role="cell">
            {{ row.name }}
          </span>

          <span :class="['sector-cell', 'sector-cell-num', changeClass(row.prevChange)]" role="cell">
            {{ pctText(row.prevChange) }}
          </span>

          <span class="sector-cell" role="cell">
            <span v-if="row.forecast" :class="['sector-tag', forecastClass(row.forecast)]">{{ row.forecast }}</span>
            <EmptyState v-else title="—" variant="inline" />
          </span>

          <div :aria-label="row.reason || undefined" :tabindex="row.reason ? 0 : undefined" class="sector-cell sector-cell-reason" role="cell">
            <template v-if="row.reason">
              <span aria-hidden="true" class="sector-reason-preview">{{ previewReason(row.reason) }}</span>
              <span aria-hidden="true" class="sector-reason-full">{{ row.reason }}</span>
            </template>
            <EmptyState v-else title="—" variant="inline" />
          </div>

          <span :class="['sector-cell', 'sector-cell-num', changeClass(row.closeChange)]" role="cell">
            {{ pctText(row.closeChange) }}
          </span>

          <span class="sector-cell" role="cell">
            <EmptyState v-if="row.hit === null" title="—" variant="inline" />
            <template v-else>
              <span :class="['sector-hit', row.hit ? 'sector-hit-yes' : 'sector-hit-no']">
                {{ row.hit ? '命中' : '未命中' }}
              </span>
              <span
                v-if="row.hitDerived"
                class="sector-hit-derived"
                title="数据侧未给命中结论，按预判方向与尾盘涨跌推算"
              >推算</span>
            </template>
          </span>
        </div>
      </div>

      <div class="sector-matrix-footer">
        * 预判方向与命中判定均来自数据侧 JSON；「推算」标记表示数据侧未给结论、由预判方向与尾盘涨跌推出。AI 分析仅供参考，不构成投资建议。
      </div>
    </div>
    <details v-if="reviewRows.length" class="cashpro-details">
      <summary>查看逐板块复盘依据</summary>
      <div class="cashpro-data-grid">
        <article v-for="row in reviewRows" :key="row.code" class="card cashpro-data-item">
          <strong>{{ row.name }}</strong>
          <small v-if="row.reasonType">{{ row.reasonType }}</small>
          <span>{{ row.review }}</span>
        </article>
      </div>
    </details>
  </section>
</template>

<script setup>
import {computed, ref} from 'vue'
import {filterSectorRows, sectorMatrix, sectorMatrixStats} from '../utils/sectors.js'
import EmptyState from './EmptyState.vue'

const props = defineProps({
  data: { type: Object, required: true },
  availability: { type: Object, default: () => ({}) },
})
const eveningUnavailable = computed(() => ['missing', 'error'].includes(props.availability?.evening?.kind))
const eveningError = computed(() => props.availability?.evening?.kind === 'error')
defineEmits(['retry-today'])

const forecastOrder = new Map([['看涨', 0], ['看跌', 1], ['震荡', 2], ['弃权', 3]])
const reasonPreviewLimit = 51
const rows = computed(() => sectorMatrix(props.data))
const sortedRows = computed(() => [...rows.value].sort(compareForecastRows))
const reviewRows = computed(() => rows.value.filter(row => row.review || row.reasonType))
const stats = computed(() => sectorMatrixStats(rows.value))
const query = ref('')
const direction = ref(null)
const hit = ref(undefined)
const filteredRows = computed(() => filterSectorRows(sortedRows.value, query.value, direction.value, hit.value))

function clearFilters() {
  query.value = ''
  direction.value = null
  hit.value = undefined
}

function compareForecastRows(a, b) {
  const aOrder = forecastOrder.get(a.forecast) ?? forecastOrder.size
  const bOrder = forecastOrder.get(b.forecast) ?? forecastOrder.size
  if (aOrder !== bOrder) return aOrder - bOrder
  if (a.forecast !== '看涨' && a.forecast !== '看跌') return 0
  if (a.prevChange === b.prevChange) return 0
  if (a.prevChange === null) return 1
  if (b.prevChange === null) return -1
  return a.forecast === '看涨' ? a.prevChange - b.prevChange : b.prevChange - a.prevChange
}

function previewReason(reason) {
  const characters = Array.from(reason)
  return characters.length <= reasonPreviewLimit
    ? reason
    : characters.slice(0, reasonPreviewLimit).join('') + '…'
}

/** 涨跌数值 → 涨红跌绿的既有语义（与全站一致） */
function changeClass(v) {
  if (v === null || v === 0) return ''
  return v > 0 ? 'sector-up' : 'sector-down'
}

/** 涨跌幅文案：正数补 +，缺数据渲染占位符 */
function pctText(v) {
  if (v === null) return '—'
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`
}

/** 预判方向 → 胶囊配色 */
function forecastClass(forecast) {
  const m = {'看涨': 'sector-tag-up', '看跌': 'sector-tag-down', '震荡': 'sector-tag-flat', '弃权': 'sector-tag-abstain'}
  return m[forecast] || 'sector-tag-flat'
}
</script>
