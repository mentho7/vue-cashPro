<template>
  <details v-if="meta || reference" class="cashpro-details">
    <summary>数据来源与快照</summary>
    <ul class="cashpro-field-list">
      <li v-if="meta?.version">协议 {{ meta.version }}</li>
      <li v-if="meta?.generatedAt">生成时间 {{ meta.generatedAt }}</li>
      <li v-if="meta?.dataAsOf">数据截止 {{ meta.dataAsOf }}</li>
      <li v-if="meta?.previousTradingDate">上一交易日 {{ meta.previousTradingDate }}</li>
      <li v-if="Number.isFinite(meta?.sectorCount)">板块数 {{ meta.sectorCount }}</li>
      <li v-if="Number.isFinite(meta?.dataCoverage)">数据覆盖 {{ meta.dataCoverage }}%</li>
      <li v-if="Array.isArray(meta?.dataSource) && meta.dataSource.length">来源 {{ meta.dataSource.join('、') }}</li>
      <li v-if="meta?.snapshotId">快照 {{ meta.snapshotId }}</li>
      <li v-if="reference?.date">晨报日期 {{ reference.date }}</li>
      <li v-if="reference?.snapshotId">晨报快照 {{ reference.snapshotId }}</li>
      <li v-if="reference?.sha256">晨报 SHA-256 {{ reference.sha256 }}</li>
    </ul>
  </details>
</template>

<script setup>
defineProps({
  meta: { type: Object, default: null },
  reference: { type: Object, default: null },
})
</script>
