<template>
  <div class="chart-card chart-timeline">
    <div class="chart-card-header">
      <div class="chart-title">{{ countdowns.length ? '未来市场事件' : timeline.title }}</div>
      <div class="chart-subtitle">{{ countdowns.length ? '北京时间 · 按自然日倒计时' : timeline.subtitle }}</div>
    </div>

    <div v-if="countdowns.length" class="countdowns">
      <div v-for="event in countdowns" :key="event.key" class="countdown">
        <span>{{ event.title }}</span>
        <time v-if="event.date" :datetime="event.date">{{ event.date }}</time>
        <strong v-if="event.date">{{ event.daysLeft === 0 ? '今天' : '还剩 ' + event.daysLeft + ' 天' }}</strong>
        <span v-else>待更新</span>
      </div>
    </div>
    <div v-if="countdowns.length && timeline.events.length" class="chart-title">{{ timeline.title }} · 晚报</div>
    <div v-if="timeline.events.length" class="timeline-body">
      <div class="timeline-line"></div>
      <div
        v-for="(evt, i) in timeline.events"
        :key="i"
        class="timeline-item"
      >
        <div :style="{ background: timelineDotColor(i) }" class="timeline-dot"></div>
        <div class="timeline-content">
          <div class="timeline-date">{{ evt.dateLabel }}</div>
          <div class="timeline-title">{{ evt.title }}</div>
          <span :style="{ color: timelineTagColor(evt.tag), background: timelineTagBg(evt.tag) }" class="timeline-tag">
            {{ evt.tag }}
          </span>
        </div>
      </div>
    </div>
    <EmptyState
      v-else-if="!countdowns.length"
      hint="当前资料里没有可展示的市场事件。"
      title="暂无市场事件"
      variant="block"
    />
    <p v-if="eventMeta.dropped > 0" class="timeline-note" role="status">
      已忽略 {{ eventMeta.dropped }} 条格式无效的事件记录。
    </p>
  </div>
</template>

<script setup>
import {computed} from 'vue'
import {timelineView} from '../utils/reports.js'
import EmptyState from './EmptyState.vue'

const props = defineProps({
  countdowns: {type: Array, default: () => []},
  today: {type: String, required: true},
  events: {type: Array, required: true},
  eventMeta: {type: Object, required: true},
})

const timeline = computed(() => timelineView(props.events, props.today, 5))

const TIMELINE_COLORS = ['#2C63E6', '#C7A86A', '#16B981', '#F2545B', '#40C7DC']
function timelineDotColor(i) { return TIMELINE_COLORS[i % TIMELINE_COLORS.length] }

const TAG_PALETTE = {
  '利好': { text: '#16B981', bg: 'rgba(22,185,129,0.12)' },
  '利空': { text: '#F2545B', bg: 'rgba(242,84,91,0.12)' },
  '默认': { text: '#7FB0FF', bg: 'rgba(127,176,255,0.10)' }
}
function timelineTagColor(tag) {
  if (tag.includes('利好')) return TAG_PALETTE['利好'].text
  if (tag.includes('利空')) return TAG_PALETTE['利空'].text
  return TAG_PALETTE['默认'].text
}
function timelineTagBg(tag) {
  if (tag.includes('利好')) return TAG_PALETTE['利好'].bg
  if (tag.includes('利空')) return TAG_PALETTE['利空'].bg
  return TAG_PALETTE['默认'].bg
}
</script>

<style scoped>
.countdowns {
  display: grid;
  gap: 8px;
  margin-bottom: 16px;
}
.countdown {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 12px;
  padding: 12px;
  background: rgba(127, 176, 255, .08);
  border-radius: 12px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.countdown time {
  color: var(--text-secondary);
  font-size: 13px;
}
.countdown strong {
  color: var(--gold, #c7a86a);
  min-width: 5.5em;
  text-align: right;
}
@media (max-width: 480px) {
  .countdown { grid-template-columns: 1fr auto; gap: 4px; }
  .countdown time { grid-column: 1; }
  .countdown strong { grid-column: 2; grid-row: 1 / 3; }
}
.timeline-note {
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.7;
}
</style>
