<template>
  <ChartCard
    :build-option="buildOption"
    :has-data="points.length >= 2"
    :height="260"
    :subtitle="subtitle"
    title="散户情绪趋势"
    empty-hint="至少需要 2 个交易日的情绪数据才能绘制趋势。"
    empty-title="暂无情绪趋势"
  />
</template>

<script setup>
import {computed} from 'vue'
import ChartCard from './ChartCard.vue'
import {CHART_COLORS, baseAxisStyle, baseTooltipStyle, verticalGradient} from '../utils/chartTheme.js'
import {sentimentTrend} from '../utils/dataLoader.js'

const props = defineProps({
  history: { type: Array, default: () => [] },
})

const points = computed(() => sentimentTrend(props.history))

const subtitle = computed(() => {
  if (!points.value.length) return '基于历史盘前情绪'
  return `${points.value[0].date} — ${points.value[points.value.length - 1].date} · 共 ${points.value.length} 个交易日`
})

/* 情绪分值 → 文字，tooltip 用 */
const SCORE_LABEL = {
  1: '狂热',
  0.5: '乐观',
  0: '中性',
  '-0.5': '谨慎',
  '-1': '悲观',
}

function buildOption() {
  const labels = points.value.map(p => p.label)
  const scores = points.value.map(p => p.score)

  return {
    animationDuration: 500,
    grid: {left: 44, right: 20, top: 20, bottom: 34, containLabel: false},
    tooltip: {
      trigger: 'axis',
      ...baseTooltipStyle(),
      formatter: (params) => {
        const p = params[0]
        if (!p) return ''
        const point = points.value[p.dataIndex]
        return `${point.date}<br/>情绪：<b style="color:${CHART_COLORS.gold}">${point.sentiment}</b>`
      },
    },
    xAxis: {
      type: 'category',
      data: labels,
      boundaryGap: false,
      ...baseAxisStyle(),
      splitLine: {show: false},
    },
    yAxis: {
      type: 'value',
      min: -1,
      max: 1,
      interval: 0.5,
      ...baseAxisStyle(),
      axisLabel: {
        color: CHART_COLORS.textMuted,
        fontSize: 11,
        formatter: (v) => SCORE_LABEL[String(v)] || '',
      },
    },
    series: [
      {
        type: 'line',
        data: scores,
        smooth: true,
        symbol: 'circle',
        symbolSize: 7,
        showSymbol: true,
        lineStyle: {width: 2.5, color: CHART_COLORS.blueLight},
        itemStyle: {
          color: CHART_COLORS.blueLight,
          borderColor: '#0B1A35',
          borderWidth: 2,
        },
        areaStyle: {
          color: verticalGradient(CHART_COLORS.blueLight, 0.28, 0.02),
        },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: {color: CHART_COLORS.splitLine, type: 'dashed'},
          label: {show: false},
          data: [{yAxis: 0}],
        },
      },
    ],
  }
}
</script>
