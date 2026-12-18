<template>
  <svg viewBox="0 0 840 520" role="button" tabindex="0" aria-label="模拟 K 线，点击改变走势"
       @pointermove="highlight($event)" @pointerleave="hover=-1" @pointercancel="hover=-1"
       @click="change(locate($event))" @keydown.enter.prevent="change(24)" @keydown.space.prevent.stop="change(24)">
    <defs>
      <linearGradient id="mist" x2="0" y2="1">
        <stop stop-color="#33bbff" stop-opacity=".19"/>
        <stop offset="1" stop-color="#168fff" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="ice" x2="0" y2="1">
        <stop stop-color="#e4fdff"/><stop offset="1" stop-color="#51caff"/>
      </linearGradient>
    </defs>
    <polygon :points="fast+' 800,490 16,490'" fill="url(#mist)"/>
    <polyline :points="slow" fill="none" stroke="#4183ff" stroke-width="1.5" opacity=".68"/>
    <polyline :points="fast" fill="none" stroke="#77dbff" stroke-width="1.4" opacity=".75"/>
    <g v-for="(c,i) in candles" :key="i" :transform="'translate('+x(i)+' 0)'"
       v-memo="[prices[i], prices[i+1], hover===i]"
       :stroke="hover===i ? '#e4fdff' : c.up ? '#9beaff' : '#568dc6'">
      <path :d="'M0 '+c.high+'V'+c.low" stroke-width="1.4"/>
      <rect x="-5" :y="c.top" width="10" :height="c.size" :fill="c.up ? 'url(#ice)' : '#0a1c33'" rx=".7"/>
      <rect x="-5" :y="480-c.vol" width="10" :height="c.vol" fill="#68c8ff" stroke="none" :opacity="c.up?.36:.15"/>
    </g>
  </svg>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue'
// 仅用于欢迎页的模拟轨迹。每根 K 线的开盘位置沿用上一根的收盘位置。
const prices = ref([358,340,350,317,300,322,339,329,366,373,351,310,324,281,265,277,235,194,216,198,230,255,243,268,308,284,296,265,220,235,203,166,177,132,87,115,139,120,163,193,174,202,186,145,158,130,100,116,84,94,56])
const hover = ref(-1)
const x = i => 16*(i+1)
const candles = computed(() => prices.value.slice(1).map((close,i) => {
  const open = prices.value[i]
  const top = Math.min(open,close)
  const size = Math.max(3,Math.abs(close-open))
  return {top,size,up:close<open,high:top-6-i*13%19,low:top+size+7+i*7%16,vol:6+size*.96+i*9%23}
}))
function average(windowSize) {
  const values = prices.value
  let sum = values[0]
  const points = []
  for (let index = 1; index < values.length; index++) {
    sum += values[index]
    if (index >= windowSize) sum -= values[index - windowSize]
    const mean = sum / Math.min(index + 1, windowSize)
    points.push(x(index - 1) + ',' + mean.toFixed(2))
  }
  return points.join(' ')
}
const fast = computed(() => average(5))
const slow = computed(() => average(11))
function locate(event) {
  const svg = event.currentTarget
  const point = new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse())
  return Math.max(0, Math.min(49, Math.round(point.x/16)-1))
}
function highlight(event) {
  if (event.pointerType !== 'touch') hover.value = locate(event)
}
let frame
function change(index) {
  cancelAnimationFrame(frame)
  const from = prices.value.slice()
  const next = from.slice()
  const anchor = from[index]
  const direction = from[index+1]<anchor ? 1 : -1
  const end = from.at(-1)<210 ? 345 : 72
  const count = from.length-1-index
  for (let j=1;j<=count;j++) {
    const t = j/count
    const trend = anchor+(end-anchor)*t
    const wave = direction*(51*Math.sin(j*.49)+18*Math.sin(j*1.67))
    next[index+j] = Math.max(38,Math.min(392,trend+wave+(Math.random()-.5)*35))
  }
  next[index+1] = Math.max(30,Math.min(400,anchor+direction*42))
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    prices.value = next
    return
  }
  const duration = 300
  const stagger = 100 / Math.max(1, count - 1)
  let start
  function draw(now) {
    start ??= now
    const elapsed = now - start
    if (elapsed >= duration + (count - 1) * stagger) {
      prices.value = next
      return
    }
    const values = from.slice()
    for (let i = index + 1; i < from.length; i++) {
      const progress = Math.min(1, Math.max(0, (elapsed - (i - index - 1) * stagger) / duration))
      const eased = progress * progress * (3 - 2 * progress)
      values[i] = Math.round((from[i] + (next[i] - from[i]) * eased) * 100) / 100
    }
    prices.value = values
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)
}
onUnmounted(()=>cancelAnimationFrame(frame))
</script>

<style scoped>
svg { width: 100%; display: block; cursor: crosshair; touch-action: manipulation; }
</style>
