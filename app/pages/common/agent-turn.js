import { acceptStep } from './agent-timeline.js';

export function createTurn(id, input) {
	return {
		id, input, state: 'running', steps: [], children: new Map(), text: '', blocks: [],
		position: new Map(), round: 0, error: '', notice: ''
	};
}

function upsert(turn, block) {
	const index = turn.position.get(block.id);
	if (index !== undefined) turn.blocks[index] = block;
	else {
		turn.position.set(block.id, turn.blocks.length);
		turn.blocks.push(block);
	}
}

export function settleTurn(turn, data) {
	if (turn.threadId && data.threadId && turn.threadId !== data.threadId) throw new Error('会话标识不一致');
	// run 的 done 没有 input。pending / trace 返回原始提问，可能属于同一线程的另一次运行。
	const hasInput = typeof data.input === 'string';
	const changed = turn.runId ? turn.runId !== data.runId : hasInput && (!!turn.threadId || turn.input !== data.input);
	if (changed) {
		if (!hasInput || !data.runId) throw new Error('缺少原始运行信息');
		// 保留响应式容器和列表位置，不能把旧问题、子任务或草稿拼到新审批上。
		const recovered = turn.runId ? 'changed' : 'pending';
		Object.assign(turn, createTurn(turn.id, data.input), { recovered, expiryCheck: undefined });
	} else if (turn.pending?.requestId !== data.pending?.requestId) {
		turn.recovered = undefined;
	}
	if (hasInput) turn.input = data.input;
	turn.runId = data.runId;
	turn.threadId = data.threadId;
	turn.text = data.output;
	turn.steps = data.steps;
	turn.blocks = [...(data.blocks ?? [])];
	turn.position = new Map(turn.blocks.map((block, i) => [block.id, i]));
	turn.round = turn.blocks.findLast(block => block.type === 'status' && block.step === 'plan')?.round ?? 0;
	turn.pending = data.status === 'waiting' ? data.pending : undefined;
	turn.state = ['waiting', 'cancelled', 'expired', 'aborted', 'error', 'limited', 'blocked'].includes(data.status)
		? data.status : 'done';
}

// block 是更新，delta 只追加到当前轮。只有 done 确认待办已保存，才能显示可操作按钮。
export function updateTurn(turn, event, data) {
	if (event === 'step') acceptStep(turn, data);
	if (event === 'block') {
		if (data.type === 'status' && data.runId) {
			if (turn.runId && turn.runId !== data.runId) throw new Error('运行标识不一致');
			turn.runId = data.runId;
		}
		if (data.type === 'status' && data.step === 'plan') turn.round = data.round;
		upsert(turn, data);
	}
	if (event === 'delta') {
		if (!turn.round) { turn.text += data.text; return; }
		const id = 'text:' + turn.round;
		const index = turn.position.get(id);
		if (index === undefined) upsert(turn, { id, type: 'text', round: turn.round, text: data.text, streaming: true });
		else turn.blocks[index].text += data.text;
	}
	if (event === 'done') settleTurn(turn, data.data);
}

// 只识别独占一行的代码围栏。所有返回值由 Vue 按纯文本插入。
export function textParts(text) {
	if (!text.includes('```')) return [{ text }];
	const parts = [];
	let lines = [];
	let language;
	function flush() {
		if (language !== undefined) parts.push({ language, code: lines.join('\n') });
		else if (lines.length) parts.push({ text: lines.join('\n') });
		lines = [];
	}
	for (const line of text.split(/\r?\n/)) {
		const match = line.match(/^\s*```([\w+.-]*)\s*$/);
		if (!match || (language !== undefined && match[1])) lines.push(line);
		else {
			flush();
			language = language === undefined ? match[1] : undefined;
		}
	}
	flush();
	return parts;
}
