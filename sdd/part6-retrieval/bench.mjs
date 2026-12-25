// Node 24。只读写新建的临时目录，测量对象为真实 FileVectorStore。
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { FileVectorStore } from '../../app/ai/store/file-vector.store.ts';

function option(name, fallback, min, max) {
	const prefix = '--' + name + '=';
	const n = Number(process.argv.find(s => s.startsWith(prefix))?.slice(prefix.length) ?? fallback);
	assert.ok(Number.isSafeInteger(n) && n >= min && n <= max, prefix + min + '…' + max);
	return n;
}
const count = option('rows', 2048, 8, 32768);
const dimension = option('dim', 96, 2, 3072);
const topK = option('k', 4, 1, count);
const samples = option('samples', 21, 3, 100);
assert.ok(count * dimension <= 4_194_304, '请把向量坐标总数控制在 4194304 以内');
let seed = 763;
function makeVector() {
	return Array.from({ length: dimension }, () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return (seed >>> 24) - 128;
	});
}
const records = Array.from({ length: count }, (_, i) => ({
	id: 'f' + i, docId: 'doc-' + Math.floor(i / 4) + '.md', text: '测试片段 ' + i,
	embedding: makeVector(), meta: { group: i % 7 }
}));
records[1].embedding = records[0].embedding.slice();
records[2].embedding.fill(0);
const questions = [records[0].embedding.slice(), makeVector(), makeVector(), makeVector()];

// 保留完整排序作为独立的结果对照。既比较 id 顺序，也比较未四舍五入的分数和公开字段。
function reference(query) {
	return records.map(({ embedding, ...doc }) => {
		const scale = Math.hypot(...query) * Math.hypot(...embedding);
		const dot = query.reduce((sum, x, i) => sum + x * embedding[i], 0);
		return { ...doc, score: scale ? dot / scale : 0 };
	}).sort((a, b) => b.score - a.score).slice(0, topK);
}
const expected = questions.map(reference);
const root = await fs.mkdtemp(join(tmpdir(), 'xeno-retrieve-'));
const file = join(root, 'index.json');
const results = {};

// 探针只在单独一次执行时生效。避免把断言自身使用的 sort 计入候选排序。
async function countWork(run, check) {
	const work = { lengths: 0, largestSort: 0, reads: 0 };
	const { hypot } = Math;
	const { sort } = Array.prototype;
	const { readFile } = fs;
	let result;
	try {
		Math.hypot = (...args) => { work.lengths++; return hypot(...args); };
		Array.prototype.sort = function (...args) {
			if (typeof this[0]?.score === 'number') work.largestSort = Math.max(work.largestSort, this.length);
			return sort.apply(this, args);
		};
		fs.readFile = function (path, ...args) {
			if (path === file) work.reads++;
			return readFile.call(this, path, ...args);
		};
		syncBuiltinESMExports();
		result = await run(0);
	} finally {
		Math.hypot = hypot;
		Array.prototype.sort = sort;
		fs.readFile = readFile;
		syncBuiltinESMExports();
	}
	await check(result, 0);
	return work;
}

async function measure(name, run, check) {
	await check(await run(0), 0);
	const elapsed = [];
	for (let trial = 0; trial < samples; trial++) {
		const i = trial % questions.length;
		const start = performance.now();
		const result = await run(i);
		elapsed.push(performance.now() - start);
		await check(result, i);
	}
	elapsed.sort((a, b) => a - b);
	const at = q => Number(elapsed[Math.ceil(q * samples) - 1].toFixed(4));
	results[name] = { p50Ms: at(0.5), p95Ms: at(0.95), work: await countWork(run, check) };
}

try {
	const create = () => new FileVectorStore(root);
	const warm = create();
	const checkOne = (value, i) => assert.deepEqual(value, expected[i]);
	const burst = store => Promise.all(questions.map(query => store.query(query, topK)));
	const checkAll = value => assert.deepEqual(value, expected);
	await measure('replace', () => warm.replaceAll(records), async (_, i) => checkOne(await warm.query(questions[i], topK), i));
	await measure('cold', i => create().query(questions[i], topK), checkOne);
	await measure('warm', i => warm.query(questions[i], topK), checkOne);
	await measure('cold4', () => burst(create()), checkAll);
	await measure('warm4', () => burst(warm), checkAll);
	const setup = { node: process.version, arch: process.arch, count, dimension, topK, samples, bytes: (await fs.stat(file)).size };
	if (process.argv.includes('--json')) console.log(JSON.stringify({ setup, results }));
	else {
		console.log(setup);
		console.table(Object.fromEntries(Object.entries(results).map(([name, { work, ...ms }]) => [name, { ...ms, ...work }])));
	}
} finally {
	await fs.rm(root, { force: true, recursive: true });
}
