<template>
  <!-- 加载中：骨架屏，区块标题先用占位条 -->
  <SectionSkeleton v-if="state === 'loading'" :tag="tag" :variant="variant" />

  <!-- 加载失败 / 数据缺失：保留区块标题，卡片位置换成统一空态 -->
  <section v-else-if="state === 'error' || state === 'empty'" class="section">
    <div class="section-header">
      <div class="section-tag">
        <div class="section-tag-line"></div>
        <span class="section-tag-label">{{ tag }}</span>
      </div>
      <h2 class="section-title">{{ title }}</h2>
      <p v-if="sub" class="section-sub">{{ sub }}</p>
    </div>

    <EmptyState
      :action-text="retryText"
      :hint="state === 'error' ? errorHint : emptyHint"
      :title="state === 'error' ? errorTitle : emptyTitle"
      :tone="state === 'error' ? 'warn' : 'muted'"
      @action="$emit('retry')"
    />
  </section>

  <!-- 就绪：渲染真实区块 -->
  <slot v-else />
</template>

<script setup>
import SectionSkeleton from './SectionSkeleton.vue'
import EmptyState from './EmptyState.vue'

defineProps({
  /** loading | ready | empty | error */
  state: { type: String, default: 'loading' },
  tag: { type: String, required: true },
  title: { type: String, default: '' },
  sub: { type: String, default: '' },
  /** 骨架屏形态：prediction | ranking | sectors | review | history */
  variant: { type: String, default: 'prediction' },
  errorTitle: { type: String, default: '数据加载失败' },
  errorHint: { type: String, default: '请检查网络后重试，其余区块不受影响。' },
  emptyTitle: { type: String, default: '暂无数据' },
  emptyHint: { type: String, default: '' },
  retryText: { type: String, default: '重新加载' },
})

defineEmits(['retry'])
</script>
