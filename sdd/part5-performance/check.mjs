// 默认只查当前源码的工作量。--compare 按固定提交交替执行同机对照，不切换工作区分支。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { arch, cpus, platform, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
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

function exportVersion(target, sha) {
	mkdirSync(target);
	const files = ['app/ai', 'app/middleware', 'app/router-schema', 'xeno-core', 'types', 'package.json', script];
	const archive = execFileSync('git', ['archive', '--format=tar', sha, '--', ...files], { cwd: root, maxBuffer: 8 * 1024 ** 2 });
	execFileSync('tar', ['-xf', '-', '-C', target], { input: archive });
	symlinkSync(join(root, 'node_modules'), join(target, 'node_modules'), 'junction');
}

function median(values) {
	const sorted = values.toSorted((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return Number(((sorted[middle] + sorted[sorted.length - 1 - middle]) / 2).toFixed(4));
}

function compare() {
	const temp = mkdtempSync(join(tmpdir(), 'xeno-compare-'));
	try {
		const dirs = { before: join(temp, 'before'), after: join(temp, 'after') };
		for (const side of Object.keys(dirs)) exportVersion(dirs[side], revisions[side]);
		assert.ok(readFileSync(join(dirs.before, script)).equals(readFileSync(join(dirs.after, script))), '两版必须使用同一份基准');
		const setup = { revisions, node: process.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model, rounds: 4, samples: 21 };
		if (!json) console.log(setup);
		const measurements = [];
		for (const count of [128, 1000]) {
			const batches = { before: [], after: [] };
			for (let round = 0; round < setup.rounds; round++) {
				const order = round % 2 ? ['after', 'before'] : ['before', 'after'];
				for (const side of order) {
					if (!json) console.log('会话', count, '第', round + 1, '轮', side);
					const { results } = run(dirs[side], count, setup.samples, side === 'before');
					batches[side].push(results);
				}
			}
			const summary = {};
			for (const name of Object.keys(batches.before[0])) {
				const stat = (side, key) => median(batches[side].map(r => r[name][key]));
				summary[name] = {
					beforeP50: stat('before', 'p50Ms'), afterP50: stat('after', 'p50Ms'),
					beforeP95: stat('before', 'p95Ms'), afterP95: stat('after', 'p95Ms')
				};
			}
			if (!json) console.table(summary);
			measurements.push({ count, summary, batches });
		}
		return { setup, measurements };
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}

if (process.argv.includes('--compare')) {
	const report = compare();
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
