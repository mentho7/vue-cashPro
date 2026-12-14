<template>
  <ChartCard
    :build-option="buildOption"
    :has-data="data.dates.length >= 1 && data.sectors.length >= 1"
    :height="heatHeight"
    :subtitle="subtitle"
    title="板块评级变动"
    empty-hint="历史数据里还没有 ranking 字段（旧数据），或所有档位均为空。"
    empty-title="暂无评级变动数据"
  />
</template>

<script setup>
import {computed} from 'vue'
import ChartCard from './ChartCard.vue'
import {CHART_COLORS, TIER_COLORS, baseAxisStyle, baseTooltipStyle} from '../utils/chartTheme.js'
import {RANKING_TIERS, rankingHeatmap} from '../utils/dataLoader.js'

const props = defineProps({
  history: { type: Array, default: () => [] },
})

const data = computed(() => rankingHeatmap(props.history))

const subtitle = computed(() => {
  const d = data.value
  if (!d.dates.length) return '基于历史 ranking 数据'
  return `${d.dates[0]} — ${d.dates[d.dates.length - 1]} · ${d.dates.length} 个交易日 · ${d.sectors.length} 个板块`
})

/* 板块多时适当加高，最多 420px，避免一张图占满屏幕 */
const heatHeight = computed(() => {
  const n = data.value.sectors.length
  return Math.max(200, Math.min(420, 60 + n * 26))
})

function buildOption() {
  const d = data.value
  const tierLabels = RANKING_TIERS.map(t => t.label)

  return {
    animationDuration: 400,
    grid: {
      left: 8,
      right: 16,
      top: 16,
      bottom: 56,
      containLabel: true,
    },
    tooltip: {
      ...baseTooltipStyle(),
      formatter: (p) => {
        const [x, y, tierIdx] = p.data
        return `${d.dates[x]}<br/>${d.sectors[y]}<br/>档位：<b style="color:${TIER_COLORS[tierIdx]}">${tierLabels[tierIdx]}</b>`
      },
    },
    xAxis: {
      type: 'category',
      data: d.dates.map(date => date.slice(5)),
      splitArea: {show: false},
      ...baseAxisStyle(),
      axisLabel: {color: CHART_COLORS.textMuted, fontSize: 10, rotate: d.dates.length > 8 ? 45 : 0},
    },
    yAxis: {
      type: 'category',
      data: d.sectors,
      splitArea: {show: false},
      ...baseAxisStyle(),
      axisLabel: {color: CHART_COLORS.textMuted, fontSize: 11},
    },
    visualMap: {
      type: 'piecewise',
      show: true,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: 12,
      itemHeight: 12,
      itemGap: 14,
      textStyle: {color: CHART_COLORS.textMuted, fontSize: 11},
      // 0=夯（最好）… 4=拉完了，用离散分档而不是连续渐变，
      // 因为档位是分类数据，连续色阶会暗示不存在的中间档
      pieces: TIER_COLORS.map((color, i) => ({
        value: i,
        label: tierLabels[i],
        color,
      })),
    },
    series: [
      {
        type: 'heatmap',
        data: d.cells,
        itemStyle: {
          borderColor: 'rgba(11,26,53,0.9)',
          borderWidth: 2,
          borderRadius: 4,
        },
        emphasis: {
          itemStyle: {
            shadowBlur: 10,
            shadowColor: 'rgba(0,0,0,0.4)',
          },
        },
        // 单元格内不写字：板块名已在纵轴，日期在横轴，格内文字会挤
        label: {show: false},
      },
    ],
  }
}
</script>
