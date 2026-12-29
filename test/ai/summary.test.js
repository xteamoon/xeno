const assert = require('node:assert/strict');
const { summary, SUMMARY_BYTES } = require('../../app/ai/sanitize.ts');

const size = value => Buffer.byteLength(JSON.stringify(value));
const sources = (count, text = '示'.repeat(500)) => ({
	hits: Array.from({ length: count }, (_, i) => ({ docId: '来源-' + i + '.md', score: 0.9 - 0.1 * i, text }))
});

describe('检索展示摘要', () => {
	it('四条中文来源均可显示且不改变模型回执', () => {
		const input = sources(4);
		const original = structuredClone(input);
		const display = summary(input);
		assert.equal(display.truncated, true);
		assert.equal(display.omitted, undefined);
		assert.ok(size(display) <= SUMMARY_BYTES);
		assert.equal(display.hits.length, 4);
		for (const [index, hit] of display.hits.entries()) {
			assert.equal(hit.docId, input.hits[index].docId);
			assert.equal(hit.score, input.hits[index].score);
			assert.match(hit.text, /^示+…$/);
		}
		assert.deepEqual(input, original);
	});

	it('按序列化字节计费，保留 Unicode 边界，先脱敏再缩短，超多来源注明省略条数', () => {
		for (const count of [1, 4, 10, 16, 17, 100]) {
			const input = sources(count, 'token=fixture-value; ' + '😃"\n\t\\\u0001'.repeat(500));
			input.hits[0].docId = '长路径/😃'.repeat(700);
			const display = summary(input);
			assert.ok(size(display) <= SUMMARY_BYTES);
			assert.equal(display.truncated, true);
			assert.ok(display.hits.length > 0);
			assert.equal(display.hits.length + (display.omitted ?? 0), count);
			assert.doesNotMatch(JSON.stringify(display), /fixture-value|\uFFFD/);
			for (const hit of display.hits) {
				assert.ok(hit.docId.isWellFormed() && hit.text.isWellFormed());
				assert.ok(hit.docId.length && hit.text.length);
			}
		}
	});

	it('小回执保持兼容，其他工具的同名字段不触发检索投影，通用摘要也不破坏 UTF-8', () => {
		for (const input of [sources(0), sources(2, '短'), { hits: [], total: 9 }]) assert.deepEqual(summary(input), input);
		for (const input of [{ ...sources(4), total: 9 }, { hits: [{ text: 'x'.repeat(3000) }] }, 'a' + '😃'.repeat(1100)]) {
			const text = summary(input);
			assert.equal(typeof text, 'string');
			assert.ok(Buffer.byteLength(text) <= SUMMARY_BYTES);
			assert.doesNotMatch(text, /\uFFFD/);
		}
	});
});
