<script setup lang="ts">
import { computed } from 'vue';
import type { VizTruncationInfo } from '../../types/studio';

const props = defineProps<{
  truncation: VizTruncationInfo;
}>();

const fullExplanation = computed(
  () =>
    `显示前 ${props.truncation.shown} / 共 ${props.truncation.total} 项（已省略 ${props.truncation.omitted} 项，最终结果按完整列表求值）`,
);
</script>

<template>
  <span
    class="viz-trunc-badge"
    :title="fullExplanation"
    :aria-label="fullExplanation"
    role="status"
  >
    <span class="viz-trunc-dot" aria-hidden="true" />
    <span>
      前 {{ truncation.shown }}/{{ truncation.total }} · +{{ truncation.omitted }} 省略
    </span>
  </span>
</template>

<style scoped>
.viz-trunc-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.26rem;
  margin-left: auto;
  flex-shrink: 0;
  max-width: 100%;
  padding: 0.08rem 0.4rem;
  border-radius: 999px;
  border: 1px solid var(--semantic-warn-border);
  background: var(--semantic-warn-soft);
  color: var(--semantic-warn);
  font-family: var(--font-mono);
  font-size: 0.63rem;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  cursor: help;
}

.viz-trunc-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: var(--semantic-warn);
  flex-shrink: 0;
}
</style>
