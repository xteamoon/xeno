const assert = require('node:assert/strict');
const { WindowChunker } = require('../../app/ai/rag/chunker.ts');

describe('切片', () => {
	it('按码点重叠，保留尾部且不产生重复尾片', () => {
		const cut = text => new WindowChunker({ size: 3, overlap: 1 }).chunk(text, { docId: 'a' }).map(item => item.text);
		assert.deepEqual(cut('天地🌏玄黄宇'), ['天地🌏', '🌏玄黄', '黄宇']);
		assert.deepEqual(cut('12345'), ['123', '345']);
		assert.deepEqual(cut(''), []);
		for (const overlap of [3, 4, -1, 0.5]) assert.throws(() => new WindowChunker({ size: 3, overlap }));
	});
});
