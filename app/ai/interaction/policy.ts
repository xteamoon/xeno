import type { HitlConfig, HumanBlock } from '../../../types/ai.d.ts';
import { AiError } from '../errors.ts';

export interface HumanPolicy {
	ttlMs: number;
	enabled: boolean;
	requirement(name: string): HumanBlock['type'] | undefined;
}

// 配置写错时拒绝启动，避免误以为某个工具已经受保护。
export function humanPolicy(config: HitlConfig = {}): HumanPolicy {
	const invalid = () => new AiError('ai.hitl 配置无效');
	if (!config || typeof config !== 'object' || Array.isArray(config)
		|| Object.keys(config).some(key => !['requireApproval', 'askUser', 'ttlMs'].includes(key))) throw invalid();
	const { requireApproval = [], askUser = false, ttlMs = 15 * 60000 } = config;
	if (!Array.isArray(requireApproval) || requireApproval.some(name => typeof name !== 'string' || !name
		|| name.trim() !== name || name === 'ask_user') || typeof askUser !== 'boolean'
		|| !Number.isSafeInteger(ttlMs) || ttlMs < 1000 || ttlMs > 86400000) throw invalid();
	const names = new Set(requireApproval);
	return {
		ttlMs, enabled: askUser || names.size > 0,
		requirement(name) {
			if (askUser && name === 'ask_user') return 'question';
			if (names.has(name)) return 'approval';
		}
	};
}
