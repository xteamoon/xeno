<template>
  <div
    class="answer"
    :class="{ streaming: block.streaming }"
  >
    <template
      v-for="(part, index) in parts"
      :key="index"
    >
      <div
        v-if="part.text !== undefined"
        class="prose"
      >
        {{ part.text }}
      </div>
      <div
        v-else
        class="snippet"
        data-block="code"
      >
        <div>{{ part.language || '代码' }}</div>
        <pre><code>{{ part.code }}</code></pre>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { textParts } from '../../common/agent-turn.js';

const props = defineProps({
	block: { type: Object, required: true }
});
// 流式阶段避免反复扫描整段代码，收到完整文字块后只解析一次。
const parts = computed(() => props.block.streaming ? [{ text: props.block.text }] : textParts(props.block.text));
</script>

<style scoped>
.answer { color: var(--xeno-block-text, #16253b); font-size: 16px; line-height: 1.8; min-width: 0; overflow-wrap: anywhere; }
.prose { white-space: pre-wrap; }
.streaming .prose::after { content: ''; display: inline-block; height: .93em; width: 3px; background: var(--xeno-block-caret, #2563eb); margin-left: 4px; }
.snippet { color: var(--xeno-block-code-fg, #e6edf8); background: var(--xeno-block-code-bg, #152137); border-radius: 10px; margin: 10px 0; overflow: hidden; }
.snippet > div { padding: 6px 14px; font-size: 12px; color: var(--xeno-block-code-meta, #c4d7f6); background: var(--xeno-block-code-head, #23314b); }
pre { margin: 0; padding: 14px; font: 13px/1.65 ui-monospace, monospace; overflow-x: auto; }
</style>
