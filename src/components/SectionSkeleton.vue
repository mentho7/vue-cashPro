<template>
  <section :aria-busy="true" :aria-label="`${tag}加载中`" class="section">
    <div class="section-header">
      <div class="section-tag">
        <div class="section-tag-line"></div>
        <span class="section-tag-label">{{ tag }}</span>
      </div>
      <div class="sk sk-title"></div>
      <div class="sk sk-sub"></div>
    </div>

    <!-- 交易观点：三块情绪/方向 + 摘要 -->
    <div v-if="variant === 'prediction'" class="card sk-card">
      <div class="pred-grid">
        <div v-for="n in 3" :key="n" class="sk-pred-block">
          <div class="sk sk-label"></div>
          <div class="sk sk-pill"></div>
        </div>
      </div>
      <div class="sk-summary">
        <div class="sk sk-label"></div>
        <div class="sk sk-line"></div>
        <div class="sk sk-line sk-line-80"></div>
      </div>
    </div>

    <!-- 板块评级：五档独立小卡 -->
    <div v-else-if="variant === 'ranking'" class="sk-rank-list">
      <div v-for="n in 5" :key="n" class="sk-rank-item">
        <div class="sk sk-tier"></div>
        <div class="sk-sectors">
          <div class="sk sk-chip"></div>
          <div class="sk sk-chip sk-chip-short"></div>
        </div>
      </div>
    </div>

    <!-- 全板块预判矩阵：统计条 + 六列表格 -->
    <div v-else-if="variant === 'sectors'" class="sk-sectors">
      <div class="sk-sectors-stats">
        <div v-for="n in 4" :key="n" class="sk sk-stat"></div>
      </div>
      <div class="sk-table">
        <div class="sk-table-head sk-sectors-row">
          <div v-for="n in 6" :key="n" class="sk sk-th"></div>
        </div>
        <div v-for="n in 6" :key="n" class="sk-table-row sk-sectors-row">
          <div v-for="c in 6" :key="c" class="sk sk-td"></div>
        </div>
      </div>
    </div>

    <!-- 复盘：三列卡片 -->
    <div v-else-if="variant === 'review'" class="sk-review-grid">
      <div v-for="n in 3" :key="n" class="sk-review-card">
        <div class="sk sk-review-icon"></div>
        <div class="sk sk-review-title"></div>
        <div class="sk sk-line"></div>
        <div class="sk sk-line sk-line-80"></div>
      </div>
    </div>

    <!-- 历史：图表行 + 表格 -->
    <div v-else class="sk-history">
      <div class="sk-charts-row">
        <div class="sk-chart-card">
          <div class="sk sk-label"></div>
          <div class="sk sk-donut"></div>
        </div>
        <div class="sk-chart-card">
          <div class="sk sk-label"></div>
          <div v-for="n in 4" :key="n" class="sk-timeline-row">
            <div class="sk sk-dot"></div>
            <div class="sk-timeline-lines">
              <div class="sk sk-line sk-line-60"></div>
              <div class="sk sk-line"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="sk-table">
        <div class="sk-table-head">
          <div v-for="n in 7" :key="n" class="sk sk-th"></div>
        </div>
        <div v-for="n in 5" :key="n" class="sk-table-row">
          <div v-for="c in 7" :key="c" class="sk sk-td"></div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
defineProps({
  /** 区块标签，与真实区块的 section-tag 文案一致 */
  tag: { type: String, required: true },
  /** prediction | ranking | sectors | review | history */
  variant: { type: String, default: 'prediction' },
})
</script>
