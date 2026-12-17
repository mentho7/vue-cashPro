<template>
  <section id="ranking" class="section">
    <div class="section-header">
      <div class="section-tag">
        <div class="section-tag-line"></div>
        <span class="section-tag-label">板块研究评级</span>
      </div>
      <h2 class="section-title">{{ data.date }} 板块研究评级</h2>
      <p class="section-sub">按研究证据强度分五档：夯 ＞ 顶级 ＞ 人上人 ＞ npc ＞ 拉完了。</p>
    </div>

    <!-- 五档评级表：每档一张独立小卡，左侧档位、右侧该档板块，无表头。
         当日数据为空时表格照常展示，各档显示占位符。 -->
    <div class="rank-list">
      <div v-for="tier in tiers" :key="tier.key" :class="['rank-item', `rank-item-${tier.key}`]">
        <div class="rank-tier">{{ tier.label }}</div>
        <div class="rank-sectors">
          <span v-for="name in tier.sectors" :key="name" class="rank-sector">{{ name }}</span>
          <EmptyState v-if="!tier.sectors.length" title="—" variant="inline" />
        </div>
      </div>
    </div>
    <details v-if="data.rankingDetails?.length" class="cashpro-details">
      <summary>查看四维评级依据</summary>
      <div class="cashpro-data-grid">
        <article v-for="item in data.rankingDetails" :key="item.sector" class="card cashpro-data-item">
          <strong>{{ item.sector }} · {{ item.grade }}</strong>
          <small v-if="Number.isFinite(item.rank)">第 {{ item.rank }} 名</small>
          <span>{{ item.reason }}</span>
          <ul class="cashpro-field-list">
            <li v-for="(label, key) in dimensionLabels" v-show="item.dimensions?.[key]" :key="key">{{ label }} {{ item.dimensions?.[key] }}</li>
            <li v-if="Number.isFinite(item.continuity)">连续支持 {{ item.continuity }} 日</li>
          </ul>
          <small v-if="item.risk">风险 {{ item.risk }}</small>
          <small v-if="item.validation">验证条件 {{ item.validation }}</small>
        </article>
      </div>
    </details>
  </section>
</template>

<script setup>
import {computed} from 'vue'
import {rankingRows} from '../utils/dataLoader.js'
import EmptyState from './EmptyState.vue'

const props = defineProps({ data: { type: Object, required: true } })

/* 始终渲染五档；当日无 ranking 数据时各档板块为空 */
const dimensionLabels = { relativeStrength: '相对强弱', turnover: '成交额', constituents: '头部成分股', event: '事件驱动' }
const tiers = computed(() => rankingRows(props.data.ranking))
</script>
