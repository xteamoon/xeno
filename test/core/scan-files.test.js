const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const scanFilesModule = require('../../xeno-core/utils/scan-files.ts');
const scanFiles = scanFilesModule.default;
const { globFiles } = scanFilesModule;
const loadModel = require('../../model/index.ts').default;
const loadService = require('../../xeno-core/loader/service.ts').default;

describe('文件扫描与双根覆盖', () => {
	it('保持与 glob 7 一致的英文排序，支持混合大小写/连字符/下划线/点号/子目录/空目录/批量 pattern 与软链', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-scan-'));
		try {
			assert.deepEqual(scanFiles(path.join(root, 'missing')), []);
			assert.deepEqual(globFiles(path.join(root, 'missing'), '**/entry.*.js'), []);

			const emptyDir = path.join(root, 'empty-only');
			fs.mkdirSync(emptyDir, { recursive: true });
			assert.deepEqual(scanFiles(emptyDir), []);

			const dirs = ['B-Dir', 'a_dir', 'a-dir', 'sub.dir', 'empty-dir', 'dir-like.js'];
			for (const dir of dirs) {
				fs.mkdirSync(path.join(root, dir), { recursive: true });
			}
			const files = [
				'Zeta.js',
				'alpha.js',
				'Beta.ts',
				'gamma.ts',
				'a-b.js',
				'a_b.js',
				'a.b.js',
				'B-Dir/Upper.js',
				'a-dir/mid-file.js',
				'a_dir/under_file.ts',
				'sub.dir/dot.file.js',
				'skip.d.ts',
				'a-dir/nested.d.ts',
				'a-dir/readme.md'
			];
			for (const rel of files) {
				fs.writeFileSync(path.join(root, rel), '');
			}
			// 有效文件软链应保留，断链软链应安全忽略而不抛错
			fs.symlinkSync(path.join(root, 'alpha.js'), path.join(root, 'link-valid.js'));
			fs.symlinkSync(path.join(root, 'missing-target.js'), path.join(root, 'link-broken.js'));

			// 与原版 glob 7.2.3 alphasort（en localeCompare）逐项对照的结果
			const expected = [
				'a_b.js',
				path.join('a_dir', 'under_file.ts'),
				'a-b.js',
				path.join('a-dir', 'mid-file.js'),
				'a.b.js',
				'alpha.js',
				path.join('B-Dir', 'Upper.js'),
				'Beta.ts',
				'gamma.ts',
				'link-valid.js',
				path.join('sub.dir', 'dot.file.js'),
				'Zeta.js'
			];

			assert.deepEqual(
				scanFiles(root).map(file => path.relative(root, file)),
				expected
			);
			assert.deepEqual(
				globFiles(root, ['**/*.js', '**/*.ts'], { excludeDts: true }).map(file => path.relative(root, file)),
				expected
			);

			fs.writeFileSync(path.join(root, 'a-dir/alpha.skill.ts'), '');
			fs.writeFileSync(path.join(root, 'B-Dir/beta.skill.js'), '');
			fs.writeFileSync(path.join(root, 'B-Dir/beta.skill.d.ts'), '');
			assert.deepEqual(
				scanFiles(root, '**/*.skill.{js,ts}').map(file => path.relative(root, file)),
				[
					path.join('a-dir', 'alpha.skill.ts'),
					path.join('B-Dir', 'beta.skill.js')
				]
			);
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	});

	it('scanFiles 对同名 .js/.ts 抛错，globFiles 不额外引入冲突检查', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-dup-'));
		try {
			fs.writeFileSync(path.join(root, 'same.js'), '');
			fs.writeFileSync(path.join(root, 'same.ts'), '');
			assert.throws(() => scanFiles(root), /\[xeno\] duplicate module:/);
			assert.deepEqual(
				globFiles(root, '**/*.{js,ts}', { excludeDts: true }).map(file => path.relative(root, file)),
				['same.js', 'same.ts']
			);
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	});

	it('双根加载时业务模块覆盖框架同名模块，模型扫描支持继承与缺失目录', () => {
		const originalCwd = process.cwd();
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-dual-'));
		try {
			process.chdir(root);
			assert.deepEqual(loadModel({}), []);

			// 双根 service 覆盖：覆盖框架自带 project service，并新增业务 custom service
			fs.mkdirSync(path.join(root, 'app/service'), { recursive: true });
			fs.writeFileSync(
				path.join(root, 'app/service/project.js'),
				'module.exports = () => class CustomProject { tag() { return "biz"; } };'
			);
			fs.writeFileSync(
				path.join(root, 'app/service/extra-item.js'),
				'module.exports = () => class ExtraItem { tag() { return "extra"; } };'
			);
			const app = { businessPath: path.join(root, 'app'), config: {} };
			loadService(app);
			assert.equal(app.service.project.tag(), 'biz');
			assert.equal(app.service.extraItem.tag(), 'extra');

			// model 扫描与继承
			fs.mkdirSync(path.join(root, 'model/demo/project'), { recursive: true });
			fs.writeFileSync(
				path.join(root, 'model/demo/model.js'),
				'module.exports = { name: "Demo", menu: [{ key: "m1", name: "Base" }] };'
			);
			fs.writeFileSync(
				path.join(root, 'model/demo/project/p1.js'),
				'module.exports = { name: "P1", menu: [{ key: "m1", name: "Over" }, { key: "m2", name: "Added" }] };'
			);
			const list = loadModel(app);
			assert.equal(list.length, 1);
			assert.equal(list[0].model.key, 'demo');
			assert.equal(list[0].project.p1.modelKey, 'demo');
			assert.deepEqual(
				list[0].project.p1.menu.map(item => `${item.key}:${item.name}`),
				['m1:Over', 'm2:Added']
			);
		} finally {
			process.chdir(originalCwd);
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
});
