<template>
  <div :class="['empty-state', `empty-state-${tone}`]" role="status">
    <svg aria-hidden="true" class="empty-state-icon" fill="none" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="12" stroke="currentColor" stroke-dasharray="3 3" stroke-width="1.5"/>
      <path d="M12 16h8" stroke="currentColor" stroke-linecap="round" stroke-width="1.5"/>
    </svg>
    <p class="empty-state-title">{{ title }}</p>
    <p v-if="hint" class="empty-state-hint">{{ hint }}</p>
    <button v-if="actionText" class="empty-state-action" type="button" @click="$emit('action')">
      {{ actionText }}
    </button>
  </div>
</template>

<script setup>
defineProps({
  title: { type: String, required: true },
  hint: { type: String, default: '' },
  /** muted=数据缺失（中性）  warn=加载失败（警示色） */
  tone: { type: String, default: 'muted' },
  actionText: { type: String, default: '' },
})

defineEmits(['action'])
</script>
