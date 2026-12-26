// Node 24。默认检查当前工作区的精确结果与工作量，耗时仅作同机观察。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { arch } from 'node:os';
import { compareVersions, root } from '../internal/compare-versions.mjs';

const script = 'sdd/part6-retrieval/bench.mjs';
const revisions = {
	before: 'a6fb70077bc4f4cae844c18dca7d70a5d24e51c0',
	after: 'ea601892c440501212ac0582b5b1840b8abc2a79'
};
const json = process.argv.includes('--json');
const workloads = [
	{ count: 16, dimension: 8, topK: 1 },
	{ count: 2048, dimension: 96, topK: 4 },
	{ count: 1024, dimension: 384, topK: 4 }
];

function run(dir, { count, dimension, topK }, samples, baseline = false) {
	const args = [script, '--rows=' + count, '--dim=' + dimension, '--k=' + topK, '--samples=' + samples, '--json'];
	const report = JSON.parse(execFileSync(process.execPath, args, { cwd: dir, encoding: 'utf8' }));
	const { bytes, ...setup } = report.setup;
	assert.deepEqual(setup, { node: process.version, arch: arch(), count, dimension, topK, samples });
	assert.ok(bytes > 0, '没有生成索引文件');
	const { results } = report;
	assert.deepEqual(results.replace.work, { lengths: baseline ? 0 : count, largestSort: 0, reads: 0 }, '重建索引');
	for (const [name, queries, cold] of [['cold', 1, true], ['warm', 1, false], ['cold4', 4, true], ['warm4', 4, false]]) {
		const lengths = baseline ? 2 * count * queries : (cold ? count : 0) + queries;
		const largestSort = baseline ? count : Math.min(count, topK);
		const reads = cold ? (baseline ? queries : 1) : 0;
		assert.deepEqual(results[name].work, { lengths, largestSort, reads }, name + ' 检查范数、排序规模和文件读取');
	}
	return report;
}

if (process.argv.includes('--compare')) {
	const report = compareVersions({
		revisions, script, json, workloads, run,
		files: ['app/ai', 'types', 'package.json']
	});
	if (json) console.log(JSON.stringify(report));
} else {
	const report = run(root, workloads[1], 5);
	if (json) console.log(JSON.stringify(report));
	else {
		console.table(Object.fromEntries(Object.entries(report.results).map(([name, row]) => [name, row.work])));
		console.log('当前源码通过 5 个精确检索场景的内容和工作量检查。');
	}
}
