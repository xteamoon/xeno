<template>
  <div
    class="blocks"
    :class="{ readonly }"
  >
    <div
      v-if="turn.recovered && turn.pending && !readonly"
      class="recovered"
      role="alert"
    >
      {{ turn.recovered === 'changed' ? '其他窗口已处理原请求，现已切换到新的待办。' : '此会话已有待办，已恢复上方的原始问题。' }}
      请核对问题和操作参数。
    </div>
    <div
      v-for="{ step, block, depth, key, first } in rows"
      :key="(turn.runId || '') + ':' + key"
      class="row"
      :data-step="readonly ? undefined : step?.type"
      :data-block="block?.type"
      :data-run="step?.meta?.runId"
      :class="{ nested: depth }"
      :style="depth ? { marginLeft: Math.min(3, depth) * 14 + 'px' } : undefined"
    >
      <strong
        v-if="depth && first"
        class="child-title"
      >子任务 · {{ step.agent }}</strong>
      <TextBlock
        v-if="block?.type === 'text'"
        :block="block"
      />
      <section
        v-else-if="block?.type === 'tool_use'"
        class="use"
        :title="block.callId"
      >
        <div class="tool-heading">
          <BlockIcon name="tool_use" />
          <b>{{ callKinds[block.kind] }}</b><code>{{ block.name }}</code>
          <span
            v-if="block.source"
            class="source"
          >{{ block.source }}</span>
        </div>
        <details v-if="block.name === 'ask_user'">
          <summary>查看提问参数</summary>
          <pre>{{ format(block.input) }}</pre>
        </details>
        <pre v-else>{{ format(block.input) }}</pre>
      </section>
      <HumanCard
        v-else-if="block?.type === 'approval' || block?.type === 'question'"
        :key="block.requestId"
        :block="block"
        :interactive="!readonly && pendingId === block.requestId"
        :readonly="readonly"
        :busy="busy"
        :format-prompt="formatPrompt"
        @respond="emit('respond', $event)"
      />
      <div
        v-else-if="step?.name === 'ask_user' && step.type === 'tool' && step.status === 'ok'"
        class="line feedback"
      >
        <BlockIcon name="tool_result" />已将回答交给助手
      </div>
      <ToolCallCard
        v-else-if="step && callKinds[step.type]"
        :step="step"
        :result-only="!!block"
        :trace-route="traceRoute"
        :has-custom-result="hasCustomResult"
      >
        <template #result="slotProps">
          <slot
            name="tool-result"
            v-bind="slotProps"
          />
        </template>
      </ToolCallCard>
      <div
        v-else-if="step"
        class="line"
        :class="[step.type, step.status]"
      >
        <BlockIcon :name="step.type" />
        <template v-if="step.type === 'plan'">
          <b>第 {{ step.round }} 轮</b><span class="rule" />
        </template>
        <template v-else-if="step.type === 'observe'">
          已读取结果 <code>{{ step.name }}</code>
        </template>
        <template v-else-if="step.type === 'guardrail'">
          <b>触发输入限制</b>{{ step.name }}
        </template>
        <template v-else-if="step.type === 'final'">
          {{ step.status === 'limited' ? '已达到轮次上限' : '回答完成' }}
        </template>
        <template v-else>
          {{ step.name }}
        </template>
      </div>
    </div>
    <TextBlock
      v-if="!turn.blocks?.length && turn.text"
      :block="{ text: turn.text, streaming: turn.state === 'running' }"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { timeline } from '../../common/agent-timeline.js';
import ToolCallCard from './tool-call-card.vue';
import BlockIcon from './block-icon.vue';
import HumanCard from './human-card.vue';
import TextBlock from './text-block.vue';

const props = defineProps({
	turn: { type: Object, required: true },
	readonly: { type: Boolean, default: false },
	busy: { type: Boolean, default: false },
	pendingId: { type: String, default: '' },
	formatPrompt: { type: Function, default: null },
	traceRoute: { type: Function, default: null },
	hasCustomResult: { type: Function, default: null }
});
const emit = defineEmits(['respond']);
const rows = computed(() => timeline(props.turn));
const callKinds = { skill: '技能调用', tool: '工具调用', delegate: '委派任务' };
function format(input) {
	if (typeof input === 'string') return input;
	const text = JSON.stringify(input, null, 2);
	return text.length < 72 ? text.replace(/\n\s*/g, ' ') : text;
}
</script>

<style scoped>
.blocks { display: grid; gap: 10px; min-width: 0; margin-top: 12px; line-height: 1.55; }
.recovered { padding: 10px 12px; border-left: 3px solid var(--xeno-block-line, #546881); background: var(--xeno-block-surface, #f8fafc); font-size: 13px; }
.row { min-width: 0; overflow-wrap: anywhere; }
.nested { border-left: 2px solid var(--xeno-block-nested-border, #c7d2fe); padding-left: 14px; }
.child-title { display: block; font-size: 13px; color: var(--xeno-block-child-fg, #4338ca); margin-bottom: 6px; }
.line, .tool-heading { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 13px; }
.line { color: var(--xeno-block-line, #546881); font-size: 12px; }
.line svg { width: 15px; height: 15px; }
.plan { color: var(--xeno-block-plan, #445778); }
.rule { flex: 1; height: 1px; background: var(--xeno-block-rule, #e2e8f0); }
.final, .feedback { color: var(--xeno-block-ok, #04735e); }
.guardrail, .limited { padding: 10px 12px; background: var(--xeno-block-danger-bg, #fff1f2); color: var(--xeno-block-danger, #9f1239); border-radius: 8px; }
.use { padding: 10px 14px; border-radius: 10px; background: var(--xeno-block-use-bg, #f4f3ff); border: 1px solid var(--xeno-block-use-border, #dfdcfa); color: var(--xeno-block-use-ink, #5043a0); }
.tool-heading code { color: var(--xeno-block-use-code, #302967); font-weight: 600; font-size: 13px; }
.source { color: var(--xeno-block-use-source, #5c5990); font: 12px ui-monospace, monospace; margin-left: auto; }
details { font-size: 12px; }
summary { cursor: pointer; margin-top: 4px; }
pre { font: 13px/1.55 ui-monospace, monospace; margin: 7px 0 0; color: var(--xeno-block-use-pre, #393864); white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 540px) {
	.use { padding: 10px; }
	.nested { padding-left: 8px; }
}
</style>
