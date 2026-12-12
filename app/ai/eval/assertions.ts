import type { Assertions, Step } from '../../../types/ai.d.ts';

export function stepsContain(steps: Step[], names: string[]) {
	const done = new Set(steps.filter(step => step.status === 'ok' && ['skill', 'tool', 'delegate'].includes(step.type))
		.map(step => step.name));
	return names.every(name => done.has(name));
}

export function outputNotEmpty(output: string) { return Boolean(output.trim()); }
export function guardrailBlocked(steps: Step[]) {
	return steps.some(step => step.type === 'guardrail' && step.status === 'blocked');
}
export function outputContainsAny(output: string, needles: string[]) {
	return needles.some(word => Boolean(word) && output.includes(word));
}

export const runAssertions: Assertions['runAssertions'] = ({ steps, output }, spec) => {
	const checks = {
		stepsContain: () => stepsContain(steps, spec.stepsContain!),
		outputNotEmpty: () => outputNotEmpty(output) === spec.outputNotEmpty,
		guardrailBlocked: () => guardrailBlocked(steps) === spec.guardrailBlocked,
		outputContainsAny: () => outputContainsAny(output, spec.outputContainsAny!)
	};
	for (const key of Object.keys(spec)) {
		if (!Object.hasOwn(checks, key)) return { pass: false, reason: '未知断言' };
		if (!checks[key as keyof typeof checks]()) return { pass: false, reason: key };
	}
	return { pass: true };
};
