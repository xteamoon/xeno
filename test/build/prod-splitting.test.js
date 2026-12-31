const assert = require('assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build, mergeConfig } = require('vite');

function writeFiles(root, files) {
	for (const [rel, content] of Object.entries(files)) {
		const full = path.join(root, rel);
		fs.mkdirSync(path.dirname(full), { recursive: true });
		fs.writeFileSync(full, content, 'utf8');
	}
}

function writePkg(root, name, css, js) {
	writeFiles(root, {
		[`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', type: 'module', exports: { '.': './index.js' } }),
		[`node_modules/${name}/style.css`]: css,
		[`node_modules/${name}/index.js`]: `import './style.css';\n${js}\n`
	});
}

function collectStaticGraph(outputs, entryFilePath) {
	const byFile = new Map(outputs.map(o => [o.fileName, o]));
	const entryChunk = outputs.find(o => o.type === 'chunk' && o.isEntry && o.facadeModuleId === entryFilePath);
	assert.ok(entryChunk, `missing entry chunk for ${entryFilePath}`);
	const visited = new Set();
	const staticCss = new Set();
	const moduleIds = new Set();
	const dynamicImports = new Set();
	const walk = (f) => {
		if (visited.has(f)) return;
		visited.add(f);
		const c = byFile.get(f);
		if (!c || c.type !== 'chunk') return;
		c.imports.forEach(walk);
		for (const css of c.viteMetadata?.importedCss ?? []) staticCss.add(css);
		for (const id of c.moduleIds ?? []) moduleIds.add(id);
		for (const dyn of c.dynamicImports ?? []) dynamicImports.add(dyn);
	};
	walk(entryChunk.fileName);
	return { entryChunk, staticCss, moduleIds, dynamicImports };
}

describe('frontendBuild 生产多入口拆包与模板回归', function() {
	this.timeout(20000);
	const prodConfig = require('../../app/vite/config/vite.prod.ts').default;
	const xenoTplPlugin = require('../../app/vite/plugins/xeno-tpl-plugin.ts').default;

	it('独占外部依赖与独占组件不得强塞给其他入口，保留共享依赖、静态/异步 CSS 与模板引用', async () => {
		const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'xeno-prod-split-')));
		try {
			writePkg(root, 'shared-lib', '.shared-lib { color: #123456; }', "export const sharedTag = n => 'shared:' + n;");
			writePkg(root, 'heavy-only-pkg', '.heavy-only-pkg { display: grid; }', "export const createHeavy = () => 'HEAVY_ONLY';");
			writeFiles(root, {
				'app/pages/common/shared-helper.css': '.shared-helper { padding: 4px; }',
				'app/pages/common/shared-helper.js': "import './shared-helper.css';\nexport const fmt = t => '[' + t + ']';",
				'app/pages/widgets/heavy-widget.css': '.heavy-widget { border: 2px solid red; }',
				'app/pages/widgets/heavy-widget.js': "import './heavy-widget.css';\nexport const heavyWidget = () => 'HEAVY_WIDGET';",
				'app/pages/plain/async-panel.css': '.async-panel { opacity: 0.9; }',
				'app/pages/plain/async-panel.js': "import './async-panel.css';\nexport const mountAsync = () => 'ASYNC_OK';",
				'app/pages/plain/entry.plain.js': "import { sharedTag } from 'shared-lib';\nimport { fmt } from '../common/shared-helper.js';\nglobalThis.__PLAIN__ = async () => fmt(sharedTag('p')) + (await import('./async-panel.js')).mountAsync();",
				'app/pages/heavy/entry.heavy.js': "import { sharedTag } from 'shared-lib';\nimport { fmt } from '../common/shared-helper.js';\nimport { createHeavy } from 'heavy-only-pkg';\nimport { heavyWidget } from '../widgets/heavy-widget.js';\nglobalThis.__HEAVY__ = () => [fmt(sharedTag('h')), createHeavy(), heavyWidget()].join('|');"
			});

			const plainEntry = path.join(root, 'app/pages/plain/entry.plain.js');
			const heavyEntry = path.join(root, 'app/pages/heavy/entry.heavy.js');
			const entries = { 'entry.plain': plainEntry, 'entry.heavy': heavyEntry };
			const warnings = [];
			const merged = mergeConfig(prodConfig, {
				root,
				logLevel: 'silent',
				plugins: [ xenoTplPlugin(entries) ],
				build: {
					outDir: path.join(root, 'app/public/dist/prod'),
					rollupOptions: { input: entries, onwarn(w) { warnings.push(w.message || String(w)); } }
				}
			});

			const outputs = [].concat(await build({ configFile: false, ...merged })).flatMap(r => r?.output ?? []);
			const assetByName = new Map(outputs.filter(o => o.type === 'asset').map(a => [a.fileName, a]));
			const plain = collectStaticGraph(outputs, plainEntry);
			const heavy = collectStaticGraph(outputs, heavyEntry);
			const hasMod = (set, re) => [...set].some(id => re.test(id));
			const cssText = set => [...set].map(f => String(assetByName.get(f)?.source ?? '')).join('\n');

			assert.strictEqual(warnings.filter(w => /Circular chunk/i.test(w)).length, 0, warnings.join('; '));
			assert.strictEqual(hasMod(heavy.moduleIds, /heavy-only-pkg/), true);
			assert.strictEqual(hasMod(heavy.moduleIds, /heavy-widget/), true);
			assert.strictEqual(hasMod(plain.moduleIds, /heavy-only-pkg/), false, 'entry.plain must not pull heavy-only-pkg');
			assert.strictEqual(hasMod(plain.moduleIds, /heavy-widget/), false, 'entry.plain must not pull heavy-widget');
			assert.strictEqual(hasMod(plain.moduleIds, /shared-lib/), true);
			assert.strictEqual(hasMod(heavy.moduleIds, /shared-lib/), true);
			assert.strictEqual(hasMod(plain.moduleIds, /shared-helper/), true);
			assert.strictEqual(hasMod(heavy.moduleIds, /shared-helper/), true);

			const plainCss = cssText(plain.staticCss);
			const heavyCss = cssText(heavy.staticCss);
			assert.match(plainCss, /\.shared-lib/);
			assert.match(plainCss, /\.shared-helper/);
			assert.doesNotMatch(plainCss, /\.heavy-only-pkg/);
			assert.doesNotMatch(plainCss, /\.heavy-widget/);
			assert.doesNotMatch(plainCss, /\.async-panel/);
			assert.match(heavyCss, /\.heavy-only-pkg/);
			assert.match(heavyCss, /\.heavy-widget/);

			assert.strictEqual(plain.dynamicImports.size, 1);
			const asyncChunk = outputs.find(o => o.type === 'chunk' && o.fileName === [...plain.dynamicImports][0]);
			assert.ok(asyncChunk);
			assert.match(cssText(asyncChunk.viteMetadata?.importedCss ?? []), /\.async-panel/);

			for (const [name, g] of [['entry.plain', plain], ['entry.heavy', heavy]]) {
				const html = fs.readFileSync(path.join(root, 'app/public/dist', `${name}.tpl`), 'utf8');
				assert.ok(html.includes(`<script type="module" src="/dist/prod/${g.entryChunk.fileName}" crossorigin></script>`));
				for (const css of g.staticCss) assert.ok(html.includes(`<link rel="stylesheet" href="/dist/prod/${css}">`));
				assert.strictEqual((html.match(/<link rel="stylesheet" href="\/dist\/prod\//g) || []).length, g.staticCss.size);
			}
		} finally {
			fs.rmSync(root, { recursive: true, force: true });
		}
	});
});
