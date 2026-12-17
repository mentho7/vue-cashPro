<template>
  <section id="sectors" class="section">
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
    <div class="sector-matrix-stats">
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
        <span class="sector-stat-label">命中 / 命中率</span>
        <span class="sector-stat-value">
          {{ stats.hits }}
          <span class="sector-stat-rate">{{ stats.rate === null ? '—' : stats.rate + '%' }}</span>
        </span>
      </div>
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
        <div v-for="row in rows" :key="row.name" class="sector-matrix-row" role="row">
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

          <span :title="row.reason" class="sector-cell sector-cell-reason" role="cell">
            <span v-if="row.reason" class="sector-reason-text">{{ row.reason }}</span>
            <EmptyState v-else title="—" variant="inline" />
          </span>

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
import {computed} from 'vue'
import {sectorMatrix, sectorMatrixStats} from '../utils/dataLoader.js'
import EmptyState from './EmptyState.vue'

const props = defineProps({ data: { type: Object, required: true } })

const rows = computed(() => sectorMatrix(props.data))
const reviewRows = computed(() => rows.value.filter(row => row.review || row.reasonType))
const stats = computed(() => sectorMatrixStats(rows.value))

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
