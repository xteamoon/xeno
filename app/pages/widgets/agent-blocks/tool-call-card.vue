<template>
  <section
    class="call"
    :class="{ failed: step.status === 'error', receipt: resultOnly }"
  >
    <header>
      <template v-if="resultOnly">
        <BlockIcon :name="step.status === 'error' ? 'info' : 'tool_result'" />
        <b>{{ step.status === 'error' ? '调用未完成' : '执行结果' }}</b>
      </template>
      <span
        v-else
        class="kind"
      >{{ step.type }}</span>
      <strong>{{ step.name }}</strong>
      <span
        v-if="step.source"
        class="source"
      >{{ step.source }}</span>
      <span class="result">{{ step.status }}</span>
      <span v-if="step.ms != null">{{ step.ms }} ms</span>
    </header>
    <router-link
      v-if="childLink"
      class="child-link"
      :to="childLink"
    >
      查看子任务 {{ step.meta.subRunId }} ↗
    </router-link>
    <div
      v-if="custom"
      class="custom-result"
    >
      <slot
        name="result"
        :step="step"
        :result-only="resultOnly"
      />
    </div>
    <div
      v-else-if="hits"
      class="evidence"
    >
      <div
        v-for="(hit, i) in hits"
        :key="i"
        class="fragment"
        data-block="source"
      >
        <div>
          <BlockIcon name="book" />
          <strong>{{ hit.docId }}</strong>
          <span v-if="Number.isFinite(hit.score)">相似度 {{ hit.score.toFixed(3) }}</span>
        </div>
        <p>{{ hit.text }}</p>
      </div>
      <span v-if="!hits.length">没有检索到资料</span>
      <span v-else-if="step.output.truncated">
        仅展示检索摘要<template v-if="step.output.omitted">
          ，另有 {{ step.output.omitted }} 条来源未展示
        </template>
      </span>
    </div>
    <div
      v-else-if="resultOnly && step.status === 'error' && step.output?.error"
      class="reason"
    >
      {{ step.output.error }}
    </div>
    <div
      v-for="field in fields"
      :key="field.key"
      class="field"
    >
      <span>{{ field.label }}</span>
      <div>
        <pre>{{ expanded[field.key] ? field.text : field.preview }}</pre>
        <button
          v-if="field.long"
          type="button"
          :aria-expanded="!!expanded[field.key]"
          @click="expanded[field.key] = !expanded[field.key]"
        >
          {{ expanded[field.key] ? '收起' : '展开全部' }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, reactive } from 'vue';
import BlockIcon from './block-icon.vue';

const props = defineProps({
	step: { type: Object, required: true },
	resultOnly: { type: Boolean, default: false },
	traceRoute: { type: Function, default: null },
	hasCustomResult: { type: Function, default: null }
});
const expanded = reactive({});
const childLink = computed(() => {
	const subRunId = props.step.type === 'delegate' ? props.step.meta?.subRunId : undefined;
	return subRunId && props.traceRoute ? props.traceRoute(subRunId) : null;
});
const custom = computed(() => props.resultOnly && Boolean(props.hasCustomResult?.(props.step)));
const hits = computed(() => props.resultOnly && Array.isArray(props.step.output?.hits)
	&& Object.keys(props.step.output).every(key => ['hits', 'truncated', 'omitted'].includes(key))
	&& props.step.output.hits.every(hit => typeof hit?.docId === 'string' && typeof hit?.text === 'string')
	? props.step.output.hits : undefined);
const fields = computed(() => ['input', 'output'].filter(key => props.step[key] !== undefined
	&& !(props.resultOnly && (custom.value || hits.value || (props.step.status === 'error' && props.step.output?.error)))).map(key => {
	const value = props.step[key];
	const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
	const lines = text.split('\n');
	const preview = lines.slice(0, 6).join('\n').slice(0, 400);
	return { key, label: key === 'input' ? '输入' : '输出', text, preview, long: text !== preview };
}));
</script>

<style scoped>
.child-link { display: block; margin: 10px 14px; color: var(--xeno-block-link, #1d4ed8); font-size: 13px; overflow-wrap: anywhere; }
.call { border: 1px solid var(--xeno-block-card-border, #e5e7eb); border-radius: 10px; background: var(--xeno-block-card-bg, #f9fafb); color: var(--xeno-block-text, #1f2937); font-size: 13px; overflow: hidden; }
header { display: flex; align-items: center; flex-wrap: wrap; gap: 9px; padding: 10px 14px; color: var(--xeno-block-muted, #475569); }
strong { font-size: 14px; color: var(--xeno-block-text, #1f2937); overflow-wrap: anywhere; }
.kind, .source { padding: 2px 6px; border-radius: 4px; background: var(--xeno-block-badge-bg, #e0e7ff); color: var(--xeno-block-badge-fg, #3730a3); font: 12px monospace; }
.source { background: var(--xeno-block-source-bg, #e2e8f0); color: var(--xeno-block-source-fg, #334155); }
.result { margin-left: auto; font-weight: 600; color: var(--xeno-block-ok, #047857); }
.failed { border-color: var(--xeno-block-error-border, #fca5a5); }
.failed .result { color: var(--xeno-block-error-fg, #b91c1c); }
.receipt { background: var(--xeno-block-receipt-bg, #f0faf7); border-color: var(--xeno-block-receipt-border, #c4e8dc); }
.receipt header { color: var(--xeno-block-receipt-ink, #066452); gap: 8px; }
.receipt strong { color: var(--xeno-block-receipt-strong, #134e4a); font: 600 13px ui-monospace, monospace; }
.receipt .source { background: var(--xeno-block-receipt-source-bg, #d7f2e9); color: var(--xeno-block-receipt-source-fg, #14554f); }
.receipt.failed { background: var(--xeno-block-danger-bg, #fff3f4); border-color: var(--xeno-block-danger-border, #fecdd3); }
.receipt.failed :is(header, strong), .reason { color: var(--xeno-block-danger, #9f1239); }
.reason { padding: 0 14px 10px; }
.custom-result { padding: 0 14px 12px; }
.evidence { display: flex; gap: 8px; flex-wrap: wrap; padding: 0 14px 12px; }
.fragment { width: 100%; padding: 10px 12px; border-radius: 8px; background: var(--xeno-block-surface, #ffffff); color: var(--xeno-block-source-title, #295f70); }
.fragment > div { display: flex; gap: 7px; align-items: center; flex-wrap: wrap; }
.fragment > div > span { margin-left: auto; color: var(--xeno-block-muted, #526379); font-size: 12px; }
.fragment p { margin: 6px 0 0; line-height: 1.7; white-space: pre-wrap; color: var(--xeno-block-text, #203449); }
.field { display: grid; grid-template-columns: 44px minmax(0, 1fr); padding: 10px 14px; border-top: 1px solid var(--xeno-block-card-border, #e5e7eb); color: var(--xeno-block-muted, #475569); }
pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; color: var(--xeno-block-text, #1f2937); }
button { border: 0; padding: 6px 0 0; background: transparent; color: var(--xeno-block-link, #1d4ed8); cursor: pointer; }
@media (max-width: 540px) {
	header, .field { padding: 10px; }
	.field { grid-template-columns: 1fr; gap: 6px; }
}
</style>
