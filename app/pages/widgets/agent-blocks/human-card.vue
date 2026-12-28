<template>
  <section
    class="human"
    :class="[block.type, block.state]"
    :data-state="block.state"
    :aria-label="title"
    :data-interactive="interactive || undefined"
  >
    <div class="heading">
      <BlockIcon :name="block.type" />
      <strong>{{ title }}</strong>
      <span
        v-if="waiting"
        class="deadline"
      >{{ readonly ? '当时等待处理' : '有效至 ' + deadline }}</span>
      <span
        v-else
        class="decision"
      >{{ states[block.state] }}</span>
    </div>
    <div class="prompt">
      {{ prompt }}
    </div>
    <div
      v-if="block.state === 'answered'"
      class="reply"
    >
      {{ block.answer }}
    </div>
    <template v-if="waiting && interactive">
      <div
        v-if="approval"
        class="actions"
      >
        <button
          type="button"
          class="primary"
          :disabled="busy"
          @click="respond('approve')"
        >
          <BlockIcon name="final" />批准执行
        </button>
        <button
          type="button"
          :disabled="busy"
          @click="respond('reject')"
        >
          拒绝
        </button>
        <button
          type="button"
          class="cancel"
          :disabled="busy"
          @click="respond('cancel')"
        >
          取消本次运行
        </button>
      </div>
      <div
        v-else-if="block.choices?.length"
        class="actions"
      >
        <button
          v-for="option in block.choices"
          :key="option"
          type="button"
          :disabled="busy"
          @click="respond('answer', option)"
        >
          {{ option }}
        </button>
        <button
          type="button"
          class="cancel"
          :disabled="busy"
          @click="respond('cancel')"
        >
          取消本次运行
        </button>
      </div>
      <form
        v-else
        @submit.prevent="respond('answer', draft.trim())"
      >
        <textarea
          v-model="draft"
          maxlength="2000"
          rows="2"
          aria-label="补充回答"
          :disabled="busy"
          placeholder="填写回答，请勿输入密码或密钥"
        />
        <div class="actions">
          <button
            class="primary"
            :disabled="busy || !draft.trim()"
          >
            提交回答
          </button>
          <button
            type="button"
            class="cancel"
            :disabled="busy"
            @click="respond('cancel')"
          >
            取消本次运行
          </button>
        </div>
      </form>
    </template>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import BlockIcon from './block-icon.vue';

const props = defineProps({
	block: { type: Object, required: true },
	interactive: { type: Boolean, default: false },
	busy: { type: Boolean, default: false },
	readonly: { type: Boolean, default: false },
	formatPrompt: { type: Function, default: null }
});
const emit = defineEmits(['respond']);
const draft = ref('');
const states = { approved: '已批准', rejected: '已拒绝', answered: '已回答', cancelled: '已取消', expired: '已过期' };
const waiting = computed(() => props.block.state === 'waiting');
const approval = computed(() => props.block.type === 'approval');
const title = computed(() => approval.value ? '操作审批' : '补充信息');
const prompt = computed(() => props.formatPrompt?.(props.block) || props.block.prompt);
const deadline = computed(() => new Date(props.block.expiresAt).toLocaleTimeString('zh-CN', {
	hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
}));
function respond(action, answer) {
	if (props.busy || !props.interactive || props.readonly || !waiting.value) return;
	emit('respond', { requestId: props.block.requestId, action, ...(action === 'answer' && { answer }) });
}
</script>

<style scoped>
.human {
	--ink: var(--xeno-block-question-ink, #174db3);
	--edge: var(--xeno-block-question-border, #b9d2fb);
	--paper: var(--xeno-block-question-bg, #f0f6ff);
	background: var(--paper); color: var(--xeno-block-text, #15263e); border: 1px solid var(--edge); border-radius: 12px;
	padding: 14px 16px; overflow-wrap: anywhere; font-size: 14px; line-height: 1.6;
}
.approval {
	--ink: var(--xeno-block-approval-ink, #92400e);
	--edge: var(--xeno-block-approval-border, #ecc27b);
	--paper: var(--xeno-block-approval-bg, #fffaeb);
}
.heading, .actions, button { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.heading { color: var(--ink); font-size: 13px; }
.deadline { font-size: 12px; margin-left: auto; font-variant-numeric: tabular-nums; }
.prompt { font-weight: 600; font-size: 16px; margin-top: 6px; white-space: pre-wrap; }
.reply { display: inline-block; white-space: pre-wrap; color: var(--ink); margin-top: 5px; font-weight: 600; }
.reply::before { content: '回答 · '; font-size: 12px; font-weight: 400; }
.actions { margin-top: 14px; }
button {
	cursor: pointer; background: var(--xeno-block-surface, #ffffff); border: 1px solid var(--edge); border-radius: 8px; padding: 8px 16px;
	color: var(--ink); font: inherit; font-weight: 600; justify-content: center; min-height: 40px;
}
.primary { color: #fff; border-color: transparent; background: var(--xeno-block-question-action, #1d4ed8); }
.approval .primary { background: var(--xeno-block-approval-action, #974208); }
button:hover:not(:disabled) { box-shadow: 0 0 0 1px var(--ink); }
button:disabled { opacity: .6; cursor: wait; }
.cancel { background: transparent; border: 0; color: var(--xeno-block-muted, #485970); font-weight: 400; margin-left: auto; padding: 6px 8px; font-size: 13px; }
textarea {
	display: block; width: 100%; background: var(--xeno-block-surface, #ffffff); border-radius: 8px; border: 1px solid var(--edge); resize: vertical;
	font: inherit; margin-top: 12px; color: var(--xeno-block-text, #14263f); padding: 8px 10px; box-sizing: border-box;
}
:is(button, textarea):focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
.human:not(.waiting) { padding: 9px 14px; background: var(--xeno-block-settled-bg, #f8fafc); border: 1px solid var(--xeno-block-settled-border, #e2e8f0); }
.human:not(.waiting) .prompt { font-size: 13px; font-weight: 400; margin-top: 2px; color: var(--xeno-block-muted, #526377); }
.decision { color: var(--xeno-block-ok, #006c51); margin-left: auto; font-weight: 600; }
:is(.rejected, .expired, .cancelled) .decision { color: var(--xeno-block-danger, #9f1239); }
@media (max-width: 540px) {
	.human { padding: 12px; }
	.prompt { font-size: 15px; }
	.actions button { flex: auto; min-height: 44px; }
	.cancel { margin: 0; }
}
</style>
