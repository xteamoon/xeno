import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

// 两种实验都由业务项目解析 xeno。校验入口和实际加载的实现，避免源码与 npm 产物混用。
export async function openLab() {
	const demo = resolve(import.meta.dirname, '../../../elpis-demo');
	const installed = process.argv.includes('--installed');
	const root = installed ? join(demo, 'node_modules/xeno') : resolve(import.meta.dirname, '../..');
	const base = installed ? join(root, 'dist') : root;
	const ext = installed ? '.js' : '.ts';
	const requireDemo = createRequire(join(demo, 'package.json'));
	assert.equal(requireDemo.resolve('xeno'), join(root, 'index.cjs'), installed
		? '请在独立的 elpis-demo 副本中安装 xeno 的 tgz，日常源码练习去掉 --installed。'
		: '请确保 elpis-demo 的 xeno 依赖指向同级源码。已安装 tgz 的副本可显式使用 --installed。');
	process.chdir(demo);
	process.env._ENV = 'local';
	const { application } = await import('../../../elpis-demo/test/helpers/application.mjs');
	const { readEvents } = await import('../../../elpis-demo/app/pages/common/ai-stream.js');
	const { ai } = requireDemo('xeno');
	assert.ok(requireDemo.cache[join(base, 'xeno' + ext)], '实际运行的 xeno 入口不正确');
	const storeModule = name => requireDemo(join(base, 'app/ai/store', name + ext));
	return { application, readEvents, ai, storeModule };
}
