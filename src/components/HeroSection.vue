<template>
  <main ref="landing" class="landing" @wheel.passive="wheel" @touchstart.passive="touchStart" @touchend.passive="touchEnd">
    <header>
      <img src="/assets/cashpro-favicon.svg" alt="" width="34" height="34">
      CashPro
    </header>
    <div class="words">
      <div class="label"><i></i>A 股研究 <span>/</span> {{ date }}</div>
      <h1>盘前瞎猜<br><em>盘后道歉</em></h1>
      <p>如果你还不每天使用CashPro，那我不要和你说话</p>
    </div>
    <div ref="market" class="market"><SignalLandscape /></div>
    <a href="#/dashboard" aria-label="进入行情看板">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="m4 10 10 10 10-10" stroke="currentColor" stroke-width="1.8"/>
      </svg>
    </a>
  </main>
</template>

<script setup>
import {onMounted,onUnmounted,ref} from 'vue'
import SignalLandscape from './SignalLandscape.vue'

const date = new Intl.DateTimeFormat('sv-SE',{ timeZone:'Asia/Shanghai' }).format(new Date())
function enter() { location.hash = '/dashboard' }
let distance = 0, last = 0, finger
function wheel(e) {
  if (e.ctrlKey || Math.abs(e.deltaX)>Math.abs(e.deltaY)) return
  if (e.timeStamp-last>200 || e.deltaY<0) distance=0
  last=e.timeStamp
  distance+=Math.max(0,e.deltaY)*[1,16,600][e.deltaMode]
  if (distance>=45) enter()
}
function touchStart(e) { finger=e.touches.length===1 ? e.touches[0] : null }
function touchEnd(e) {
  if (!finger || e.touches.length) return
  const end=e.changedTouches[0]
  const dy=finger.clientY-end.clientY
  if (dy>46 && dy>Math.abs(finger.clientX-end.clientX)) enter()
  finger=null
}
function keyboard(e) {
  if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
  if (['ArrowDown','PageDown',' '].includes(e.key)) {
    e.preventDefault()
    enter()
  }
}
const landing = ref(null)
const market = ref(null)
let gridObserver

function alignGrid() {
  const page = landing.value
  const pageBounds = page.getBoundingClientRect()
  const chart = market.value.querySelector('svg')
  const chartBounds = market.value.getBoundingClientRect()
  const step = chartBounds.width * 80 / chart.viewBox.baseVal.width

  page.style.setProperty('--grid-step', step + 'px')
  page.style.setProperty('--grid-x', (chartBounds.left - pageBounds.left) + 'px')
  page.style.setProperty('--grid-y', (chartBounds.top - pageBounds.top) + 'px')
}

onMounted(() => {
  alignGrid()
  gridObserver = new ResizeObserver(alignGrid)
  gridObserver.observe(landing.value)
  gridObserver.observe(market.value)
  window.addEventListener('keydown', keyboard)
})
onUnmounted(() => {
  gridObserver?.disconnect()
  window.removeEventListener('keydown', keyboard)
})
</script>

<style scoped>
.landing {
  position:relative;
  isolation:isolate;
  overflow:clip;
  display:grid;
  grid-template-columns: 41% 59%;
  align-items:center;
  padding: 100px 4% 100px 8%;
  background:radial-gradient(ellipse 72% 94% at 96% 49%,#0d233a 0%,#0a192b 37%,#070f1c 69%,#040912 100%);
  color:#f1f7ff;
  --ice:#8bdeff;
}
.landing::before {
  content:'';
  position:absolute;
  inset:0;
  z-index:-1;
  pointer-events:none;
  background-image:linear-gradient(to right,#8edfff18 1px,transparent 1px),
                   linear-gradient(to bottom,#8edfff18 1px,transparent 1px);
  background-size:var(--grid-step, 72px) var(--grid-step, 72px);
  background-position:var(--grid-x, 0px) var(--grid-y, 0px);
  mask-image:radial-gradient(ellipse 70% 83% at 82% 48%,#000 29%,#000b 55%,#0003 76%,transparent 100%);
}
header {
  position:absolute; left:5%; top:4vh; display:flex; align-items:center; gap:12px;
  font: 700 25px Arial,sans-serif; letter-spacing:-.04em;
}
.label {display:flex;align-items:center;gap:14px;color:var(--ice);font:14px Consolas,monospace;letter-spacing:.09em}
.label span {opacity:.46}
i {width:7px;height:7px;background:currentColor;box-shadow:0 0 14px currentColor}
h1 {margin:30px 0 22px;font-size:clamp(52px,6.2vw,112px);line-height:1.16;letter-spacing:.025em;font-weight:800}
em {color:var(--ice);font-style:normal}
p {font-size:clamp(14px,1.2vw,19px);color:#b2c2d5;line-height:1.9;text-wrap:balance}
.market {mask-image:linear-gradient(90deg,transparent,black 14%,black 97%,transparent)}
.market :deep(svg) {animation:chart-enter .42s ease-out}
@keyframes chart-enter {
  from {opacity:0;transform:translateX(12px)}
}
a {position:absolute;bottom:4vh;left:50%;transform:translateX(-50%);color:var(--ice);padding:12px;display:flex}
a svg {animation:float 2.6s ease-in-out infinite}
@keyframes float {50% {transform:translateY(7px);opacity:.45}}
@media(max-width:760px) and (orientation:portrait) {
  .landing {
    grid-template-columns:100%;
    align-content:center;
    gap:5vh;
    gap:5dvh;
    padding:88px 0 74px;
    padding-top:clamp(70px, 12dvh, 88px);
    padding-bottom:max(74px, calc(60px + env(safe-area-inset-bottom, 0px)));
  }
  header {top:3vh;left:7%;font-size:22px}
  .market {width:100%;max-width:58dvh;justify-self:center}
  .words {padding:0 7%}
  h1 {font-size:clamp(42px,12.8vw,76px);margin:18px 0 14px}
  a {bottom:2vh;bottom:max(2dvh, env(safe-area-inset-bottom, 0px))}
}
@media(max-width:760px) and (orientation:portrait) and (max-height:680px) {
  .landing {gap:12px}
}
@media(max-height:550px) and (orientation:landscape) {
  .landing {padding:58px 4% 50px 7%}
  header {top:12px;font-size:18px}
  h1 {font-size:7vw;margin:12px 0}
  .market {max-width:105vh}
  a {bottom:0}
}
@media(prefers-reduced-motion:reduce) {a svg,.market :deep(svg) {animation:none}}
</style>
