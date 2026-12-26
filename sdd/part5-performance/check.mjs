// 默认只查当前源码的工作量。--compare 按固定提交交替执行同机对照，不切换工作区分支。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { arch } from 'node:os';
import { compareVersions, root } from '../internal/compare-versions.mjs';

const script = 'sdd/part5-performance/bench.mjs';
const revisions = {
	before: '092b78bbdaf4548bb9f5126cf96bcb25fe2edd2e',
	after: '724079f7085d53ee69656f6154e20a4f205a4c5c'
};
const json = process.argv.includes('--json');

function run(dir, count, samples, baseline = false) {
	const args = [script, '--threads=' + count, '--samples=' + samples, '--json'];
	const report = JSON.parse(execFileSync(process.execPath, args, { cwd: dir, encoding: 'utf8' }));
	const { setup, results } = report;
	assert.deepEqual(setup, { node: process.version, arch: arch(), count, samples, pageSize: 8, parallel: 4 });
	const page = setup.pageSize + 1;
	const work = name => results[name].work;
	for (const name of ['http1000', 'tool1000']) {
		assert.equal(work(name).compile ?? 0, baseline ? 1000 : 0, name + ' 重复进入 compile');
	}
	assert.equal(work('resume100').loads, baseline ? 200 : 100, '每次明确续问的底层读取');
	assert.equal(work('text1000').concat ?? 0, baseline ? 999 : 0, '纯字符串流的 SDK 合并');
	assert.deepEqual(work('listCold'), { files: count, scans: 1 }, '首次查询必须只读一遍全目录');
	for (const name of ['listWarm', 'listNext', 'writeThenList']) {
		assert.equal(work(name).scans ?? 0, baseline ? 1 : 0, name + ' 目录扫描次数');
		const files = work(name).files;
		assert.ok(baseline ? files === count : files >= setup.pageSize && files <= page, name + ' 正文读取量 ' + files);
	}
	const burst = work('listBurst4');
	assert.equal(burst.scans, baseline ? setup.parallel : 1, '并发首次查询的目录扫描次数');
	assert.ok(baseline ? burst.files === count * setup.parallel :
		burst.files >= count && burst.files <= count + page * (setup.parallel - 1), '并发正文读取量 ' + burst.files);
	return report;
}

if (process.argv.includes('--compare')) {
	const report = compareVersions({
		revisions, script, json, dependencies: true,
		files: ['app/ai', 'app/middleware', 'app/router-schema', 'xeno-core', 'types', 'package.json'],
		workloads: [{ count: 128 }, { count: 1000 }],
		run: (dir, { count }, samples, baseline) => run(dir, count, samples, baseline)
	});
	if (json) console.log(JSON.stringify(report));
} else {
	const report = run(root, 128, 5);
	if (json) console.log(JSON.stringify(report));
	else {
		const work = Object.fromEntries(Object.entries(report.results).map(([name, row]) => [name, {
			compile: 0, loads: 0, concat: 0, scans: 0, files: 0, ...row.work
		}]));
		console.table(work);
		console.log('当前源码通过 9 个场景的内容和工作量检查。');
	}
}
