import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { HumanBlock, HumanDecision, LlmMessage, MemoryScope, TraceRecord } from '../../../types/ai.d.ts';
import type { CheckedCall } from '../runtime/executor.ts';
import type { Question } from '../tool/builtin/ask-user.tool.ts';
import { AiError } from '../errors.ts';
import { sanitize } from '../sanitize.ts';

export interface Receipt { payload: unknown; status: 'ok' | 'error' }
export interface Cursor { iteration: number; messages: LlmMessage[]; receipts: Receipt[] }
export interface Position { round: number; index: number }
export interface Pause {
	agent: string;
	threadId: string;
	runId: string;
	revision?: string;
	requestId: string;
	cursor: Cursor;
}
export interface InteractionWriter {
	ttlMs: number;
	save(scope: MemoryScope, pause: Pause): Promise<void>;
}
export interface Continuation { pause: Pause; previous: TraceRecord; decision: HumanDecision }

export function ask(call: CheckedCall, round: number, ttlMs: number): HumanBlock {
	const { name, callId, required } = call;
	const question = required === 'question' ? call.input as Question : undefined;
	const requestId = randomUUID();
	return {
		id: 'human:' + requestId, type: required!, round, name, callId, requestId,
		prompt: question?.question ?? '允许本次调用 ' + name + ' 吗？',
		...(question?.choices ? { choices: question.choices } : {}),
		state: 'waiting', expiresAt: Date.now() + ttlMs
	};
}

export function resolveCard(card: HumanBlock, decision: HumanDecision): HumanBlock {
	if (decision.action === 'answer') return { ...card, state: 'answered', answer: decision.answer };
	return { ...card, state: decision.action === 'approve' ? 'approved' : 'rejected' };
}

export function changed(): never {
	throw new AiError('待处理调用已变更，请重新发起', 40904);
}

// 只保存当前用户消息以后的模型与工具内容，禁止把旧历史、系统提示、函数或密钥写入文件。
export function checkedCursor(cursor: Cursor): Cursor {
	const encoded = JSON.stringify(cursor);
	if (Buffer.byteLength(encoded) > 256 * 1024) throw new AiError('待处理上下文过大，请缩短任务', 41301);
	const snapshot = JSON.parse(encoded) as Cursor;
	if (snapshot.messages.some(m => m.role !== 'assistant' && m.role !== 'tool')
		|| !isDeepStrictEqual(sanitize(snapshot), snapshot)) throw new AiError('待处理上下文含敏感信息，无法保存', 442);
	const last = snapshot.messages.at(-1);
	if (last?.role !== 'assistant' || !last.tool_calls?.[snapshot.receipts.length]
		|| !Number.isSafeInteger(snapshot.iteration) || snapshot.iteration < 1) changed();
	return snapshot;
}

// 只有继续位置上的那次调用能消费决定。即使模型在下一轮复用了 callId，也必须重新审批。
export function matchesPosition({ cursor }: Pause, { round, index }: Position) {
	return cursor.iteration === round && cursor.receipts.length === index;
}

export function verifyCall({ previous, decision }: Continuation, call: CheckedCall): HumanDecision {
	const card = previous.pending;
	const use = previous.blocks?.at(-2);
	const kind = call.source === 'agent' ? 'delegate' : call.kind;
	if (!card || card.type !== call.required || card.callId !== call.callId || card.name !== call.name
		|| use?.type !== 'tool_use' || use.name !== call.name || use.callId !== call.callId || use.round !== card.round
		|| use.kind !== kind || use.source !== call.source || !isDeepStrictEqual(use.input, call.input)) changed();
	return decision;
}
