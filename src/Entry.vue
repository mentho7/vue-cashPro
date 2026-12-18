<template>
  <Transition name="pass" @after-enter="enteringDashboard = false">
    <HeroSection v-if="landing" />
    <App v-else :defer-details="enteringDashboard" />
  </Transition>
</template>

<script setup>
import {ref,onMounted,onUnmounted} from 'vue'
import {loadManifest,loadToday,revalidateServerDate} from './utils/dataLoader.js'
import HeroSection from './components/HeroSection.vue'
import App from './App.vue'

const landing = ref(true)
const enteringDashboard = ref(false)
function route(event) {
  if (!location.hash || location.hash === '#hero') history.replaceState(null,'','#/landing')
  const next = location.hash === '#/landing'
  if (next || location.hash !== '#/dashboard') enteringDashboard.value = false
  else if (landing.value) enteringDashboard.value = Boolean(event)
  if (next !== landing.value || next || location.hash === '#/dashboard') {
    window.scrollTo({top:0,behavior:'instant'})
  }
  landing.value = next
  document.title = next ? 'CashPro · 盘前瞎猜，盘后道歉' : 'CashPro · 行情看板'
}
// 直接打开看板没有进场动画，不推迟其他区块。
route()
// 只预取首屏和索引，历史明细等实际进入看板再请求。
let cancelWarmup
onMounted(() => {
  if (!landing.value || navigator.connection?.saveData) return
  const warmup = async () => {
    if (!landing.value) return
    await revalidateServerDate()
    if (landing.value) await Promise.allSettled([loadToday(), loadManifest()])
  }
  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(warmup, {timeout: 800})
    cancelWarmup = () => window.cancelIdleCallback(id)
  } else {
    const id = window.setTimeout(warmup, 150)
    cancelWarmup = () => window.clearTimeout(id)
  }
})
onUnmounted(() => cancelWarmup?.())
window.addEventListener('hashchange',route)
onUnmounted(()=>window.removeEventListener('hashchange',route))
</script>

<style>
html:has(.pass-enter-active) {overflow:hidden}
/* 退场页脱离文档流，优先级须高于封面 scoped 的 position:relative。 */
#app > .pass-leave-active {position:fixed;inset:0;overflow:hidden}
.pass-enter-active,.pass-leave-active {
  --pass-height:100vh;
  pointer-events:none;
  transition:transform .62s cubic-bezier(.32,.08,.12,1);
  will-change:transform;
}
@supports (height:100dvh) {
  .pass-enter-active,.pass-leave-active {--pass-height:100dvh}
}
.landing.pass-enter-active,.landing.pass-leave-active {z-index:101;height:var(--pass-height)}
.landing.pass-enter-from,.landing.pass-leave-to {transform:translate3d(0,calc(-1 * var(--pass-height)),0)}
.page.pass-enter-from,.page.pass-leave-to {transform:translate3d(0,var(--pass-height),0)}
@media(prefers-reduced-motion:reduce) {.pass-enter-active,.pass-leave-active {transition:none}}
</style>
