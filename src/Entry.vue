<template>
  <Transition name="pass">
    <HeroSection v-if="landing" />
    <App v-else />
  </Transition>
</template>

<script setup>
import {ref,onUnmounted} from 'vue'
import HeroSection from './components/HeroSection.vue'
import App from './App.vue'

const landing = ref(true)
function route() {
  if (!location.hash || location.hash === '#hero') history.replaceState(null,'','#/landing')
  const next = location.hash === '#/landing'
  if (next !== landing.value || next || location.hash === '#/dashboard') {
    window.scrollTo({top:0,behavior:'instant'})
  }
  landing.value = next
  document.title = next ? 'CashPro · 盘前瞎猜，盘后道歉' : 'CashPro · 行情看板'
}
route()
window.addEventListener('hashchange',route)
onUnmounted(()=>window.removeEventListener('hashchange',route))
</script>

<style>
.pass-leave-active {position:fixed;inset:0;pointer-events:none;z-index:101;transition:transform .52s cubic-bezier(.65,0,.2,1),opacity .5s}
.pass-enter-active {transition:transform .58s cubic-bezier(.22,.68,.25,1),opacity .42s}
.landing.pass-leave-to,.page.pass-enter-from {opacity:0}
.landing.pass-leave-to {transform:translateY(-40vh)}
.page.pass-enter-from {transform:translateY(18vh)}
.landing.pass-enter-from {opacity:0;transform:translateY(-18vh)}
.page.pass-leave-to {opacity:0;transform:translateY(35vh)}
@media(prefers-reduced-motion:reduce) {.pass-enter-active,.pass-leave-active {transition:none}}
</style>
