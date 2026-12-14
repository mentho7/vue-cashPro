/**
 * 图表主题常量（v2.7.0）
 *
 * 与 ECharts 库本身**分开**：这里只有纯数据（颜色、通用样式函数），
 * 可以被组件同步引入而不把 echarts 拖进首屏包。
 * 真正需要 echarts 实例的地方（如 LinearGradient）走 ChartCard 提供的
 * 动态加载版本，见 echartsSetup.js。
 */

/* 与站点深蓝主题统一的图表配色 */
export const CHART_COLORS = {
  text: '#D6DDEC',
  textMuted: '#6A7892',
  axis: 'rgba(42,56,85,0.9)',
  splitLine: 'rgba(42,56,85,0.45)',
  blue: '#2C63E6',
  blueLight: '#7FB0FF',
  gold: '#C7A86A',
  green: '#16B981',
  red: '#F2545B',
  purple: '#A78BFA',
}

/** 五档评级的渐变色（夯 → 拉完了） */
export const TIER_COLORS = ['#F2545B', '#C7A86A', '#A78BFA', '#8A9BB8', '#707C90']

/** 通用坐标轴样式 */
export function baseAxisStyle() {
  return {
    axisLine: {lineStyle: {color: CHART_COLORS.axis}},
    axisTick: {show: false},
    axisLabel: {color: CHART_COLORS.textMuted, fontSize: 11},
    splitLine: {lineStyle: {color: CHART_COLORS.splitLine, type: 'dashed'}},
  }
}

/** 通用 tooltip 样式 */
export function baseTooltipStyle() {
  return {
    backgroundColor: 'rgba(15,26,46,0.96)',
    borderColor: '#2A3855',
    borderWidth: 1,
    textStyle: {color: CHART_COLORS.text, fontSize: 12},
    extraCssText: 'border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,0.45);',
  }
}

/** 纵向渐变的纯 CSS 色标，避免为了 LinearGradient 引入整个 echarts */
export function verticalGradient(color, from = 0.85, to = 0.25) {
  return {
    type: 'linear',
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      {offset: 0, color: withAlpha(color, from)},
      {offset: 1, color: withAlpha(color, to)},
    ],
  }
}

/** #RRGGBB + alpha → rgba() */
function withAlpha(hex, alpha) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}
