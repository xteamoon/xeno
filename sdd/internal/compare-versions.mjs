import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { arch, cpus, platform, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const root = resolve(import.meta.dirname, '../..');

function exportVersion(target, sha, files, dependencies) {
	mkdirSync(target);
	const archive = execFileSync('git', ['archive', '--format=tar', sha, '--', ...files], { cwd: root, maxBuffer: 8 * 1024 ** 2 });
	execFileSync('tar', ['-xf', '-', '-C', target], { input: archive });
	if (dependencies) symlinkSync(join(root, 'node_modules'), join(target, 'node_modules'), 'junction');
}

function median(values) {
	const sorted = values.toSorted((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return Number(((sorted[middle] + sorted[sorted.length - 1 - middle]) / 2).toFixed(4));
}

// 每版独立进程，交替执行。比较前要求两份基准文件完全相同。
export function compareVersions({ revisions, files, script, workloads, run, json, dependencies = false }) {
	const temp = mkdtempSync(join(tmpdir(), 'xeno-compare-'));
	try {
		const dirs = { before: join(temp, 'before'), after: join(temp, 'after') };
		for (const side of Object.keys(dirs)) exportVersion(dirs[side], revisions[side], [...files, script], dependencies);
		assert.ok(readFileSync(join(dirs.before, script)).equals(readFileSync(join(dirs.after, script))), '两版必须使用同一份基准');
		const setup = { revisions, node: process.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model, rounds: 4, samples: 21 };
		if (!json) console.log(setup);
		const measurements = [];
		for (const workload of workloads) {
			const batches = { before: [], after: [] };
			for (let round = 0; round < setup.rounds; round++) {
				const order = round % 2 ? ['after', 'before'] : ['before', 'after'];
				for (const side of order) {
					if (!json) console.log(workload, '第', round + 1, '轮', side);
					const { results } = run(dirs[side], workload, setup.samples, side === 'before');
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
			measurements.push({ ...workload, summary, batches });
		}
		return { setup, measurements };
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
}
