<template>
  <!-- tag：胶囊样式，用于标签位（如利好/利空方向为空） -->
  <span v-if="variant === 'tag'" :class="['empty', 'empty-tag', `empty-tag-${tone}`]">{{ title }}</span>

  <!-- inline：行内占位，用于表格单元格、字段位 -->
  <span v-else-if="variant === 'inline'" :class="['empty', 'empty-inline', `empty-inline-${tone}`]">
    {{ title }}
  </span>

  <!-- block：区块级空态，虚线卡片 + 图标 + 可选操作 -->
  <div v-else :class="['empty-state', `empty-state-${tone}`]" role="status">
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
/**
 * 统一空态 / 数据缺失占位（v2.5.0）
 *
 * 三种形态覆盖全部使用场景，配色与间距统一，避免各卡片各写一套：
 *   block  — 区块级（虚线卡片 + 图标 + 提示 + 可选按钮）
 *   inline — 行内字段（表格单元格、段落位置）
 *   tag    — 胶囊标签位（方向、评级档位）
 */
defineProps({
  /** block | inline | tag */
  variant: { type: String, default: 'block' },
  /** 缺失时的占位文案 */
  title: { type: String, default: '—' },
  /** 仅 block 形态使用：补充说明 */
  hint: { type: String, default: '' },
  /** muted=数据缺失（中性） warn=加载失败（警示色） */
  tone: { type: String, default: 'muted' },
  /** 仅 block 形态使用：操作按钮文案，留空则不渲染按钮 */
  actionText: { type: String, default: '' },
})

defineEmits(['action'])
</script>
