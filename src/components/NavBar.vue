<template>
  <nav class="nav">
    <div class="nav-brand">
      <img alt="" class="nav-brand-icon" height="30" src="/assets/cashpro-favicon.svg" width="30">
      <span class="nav-brand-text">CashPro</span>
    </div>

    <button
      :aria-controls="menuId"
      :aria-expanded="menuOpen"
      :class="{ open: menuOpen }"
      :id="toggleId"
      aria-label="菜单"
      class="nav-toggle"
      type="button"
      @click="toggle"
      @keydown.esc="closeMenu(true)"
    >
      <span class="nav-toggle-bar"></span>
      <span class="nav-toggle-bar"></span>
      <span class="nav-toggle-bar"></span>
    </button>

    <div :class="{ open: menuOpen }" :id="menuId" class="nav-links" @keydown.esc="closeMenu(true)">
      <a class="nav-link" href="#hero" @click="menuOpen = false">首页</a>
      <a class="nav-link" href="#prediction" @click="menuOpen = false">交易观点</a>
      <a class="nav-link" href="#ranking" @click="menuOpen = false">板块评级</a>
      <a class="nav-link" href="#sectors" @click="menuOpen = false">板块预判</a>
      <a class="nav-link" href="#review" @click="menuOpen = false">复盘</a>
      <a class="nav-link" href="#history" @click="menuOpen = false">历史</a>
    </div>
  </nav>
</template>

<script setup>
import {ref} from 'vue'

const menuId = 'nav-menu-links'
const toggleId = 'nav-menu-toggle'
const menuOpen = ref(false)

function toggle() {
  menuOpen.value = !menuOpen.value
}

/** 关闭菜单；restoreFocus 为真时把焦点还给触发按钮（Esc 关闭场景） */
function closeMenu(restoreFocus) {
  if (!menuOpen.value) return
  menuOpen.value = false
  if (restoreFocus && typeof document !== 'undefined') {
    document.getElementById(toggleId)?.focus()
  }
}
</script>
