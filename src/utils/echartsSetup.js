/**
 * ECharts 按需引入（v2.7.0）
 *
 * 只注册实际用到的图表与组件，避免把整个 echarts 打进产物：
 *   LineChart    — 情绪趋势线、评分趋势线
 *   BarChart     — 评分趋势柱
 *   HeatmapChart — 板块评级变动热力图
 *
 * 该模块由 ChartCard.vue 动态 import，因此 ECharts 不会进首屏包。
 * 纯样式常量在 chartTheme.js，可安全地同步引入。
 */

import * as echarts from 'echarts/core'
import {BarChart, HeatmapChart, LineChart} from 'echarts/charts'
import {
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import {CanvasRenderer} from 'echarts/renderers'

echarts.use([
  LineChart,
  BarChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  MarkLineComponent,
  CanvasRenderer,
])

export {echarts}
