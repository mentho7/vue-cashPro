<template>
  <ChartCard
    :build-option="buildOption"
    :has-data="points.length >= 2"
    :height="260"
    :subtitle="subtitle"
    title="预测评分趋势"
    empty-hint="至少需要 2 个交易日的命中结果才能绘制评分趋势。"
    empty-title="暂无评分趋势"
  />
</template>

<script setup>
import {computed} from 'vue'
import ChartCard from './ChartCard.vue'
import {CHART_COLORS, baseAxisStyle, baseTooltipStyle, verticalGradient} from '../utils/chartTheme.js'
import {scoreTrend} from '../utils/dataLoader.js'

const props = defineProps({
  history: { type: Array, default: () => [] },
})

const points = computed(() => scoreTrend(props.history))

const subtitle = computed(() => {
  if (!points.value.length) return '基于历史命中结果折算'
  return `${points.value[0].date} — ${points.value[points.value.length - 1].date} · 共 ${points.value.length} 个交易日`
})

function buildOption() {
  const labels = points.value.map(p => p.label)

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
        return `${point.date}<br/>命中：<b style="color:${CHART_COLORS.gold}">${point.hitResult}</b><br/>` +
          `得分：${point.score}<br/>3 日均值：${point.movingAvg}`
      },
    },
    legend: {
      show: true,
      right: 0,
      top: 0,
      itemWidth: 10,
      itemHeight: 10,
      textStyle: {color: CHART_COLORS.textMuted, fontSize: 11},
      data: ['单日得分', '3 日均值'],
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
      min: 0,
      max: 100,
      interval: 25,
      ...baseAxisStyle(),
    },
    series: [
      {
        name: '单日得分',
        type: 'bar',
        data: points.value.map(p => p.score),
        barWidth: '46%',
        itemStyle: {
          borderRadius: [4, 4, 0, 0],
          color: verticalGradient(CHART_COLORS.blue, 0.85, 0.25),
        },
      },
      {
        name: '3 日均值',
        type: 'line',
        data: points.value.map(p => p.movingAvg),
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: {width: 2, color: CHART_COLORS.gold},
        itemStyle: {color: CHART_COLORS.gold, borderColor: '#0B1A35', borderWidth: 2},
      },
    ],
  }
}
</script>
