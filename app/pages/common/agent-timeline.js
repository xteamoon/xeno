// SSE 的子步骤早于父 delegate。先显示尚未归属的组，收到 subRunId 后移动到对应卡片下。
export function timeline(turn) {
	const rows = [];
	const displayed = new Set();
	function append(steps, runId = 'root') {
		if (!steps || displayed.has(runId)) return;
		displayed.add(runId);
		for (const [index, step] of steps.entries()) {
			rows.push({ key: runId + ':' + index, step, depth: step.meta?.depth ?? 0, first: index === 0 });
			const child = step.meta?.subRunId;
			if (child) append(turn.children?.get(child), child);
		}
	}
	if (turn.blocks?.length) {
		for (const block of turn.blocks) {
			const step = asStep(block);
			rows.push({ key: block.id, block, step, depth: 0 });
			if (block.subRunId) append(turn.children?.get(block.subRunId), block.subRunId);
		}
	} else append(turn.steps);
	for (const [runId, steps] of turn.children ?? []) append(steps, runId);
	return rows;
}

function asStep(block) {
	if (block.type === 'status') return { ...block, type: block.step };
	if (block.type === 'tool_result') return { ...block, type: block.kind, meta: { subRunId: block.subRunId } };
}

export function acceptStep(turn, step) {
	const id = step.meta?.runId;
	if (!id) return turn.steps.push(step);
	if (!turn.children.has(id)) turn.children.set(id, []);
	turn.children.get(id).push(step);
}
