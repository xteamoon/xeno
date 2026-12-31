#!/usr/bin/env node
// Part8 前端静态产物依赖图测量与预算回归脚本（不发布）
// 用法：node sdd/part8-deps-bundle/check.mjs [--demo <dir>] [--installed] [--json <file>] [--baseline <file>] [--measure-only] [--verify-tpl]

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const GZIP_LEVEL = 9;
const NON_EDITOR = ['entry.auth', 'entry.project-list', 'entry.dashboard'];
const EDITOR = 'entry.demo';
const ALL_ENTRIES = [...NON_EDITOR, EDITOR];
const MONACO_RE = /(?:^|[\\/])node_modules[\\/]monaco-editor(?:-vue3)?(?:[\\/]|$)/;
const WORKER_RE = /worker.*\.(?:m?js)$/;

const isPosInt = n => Number.isInteger(n) && n > 0;
const toBuf = v => (Buffer.isBuffer(v) ? v : v instanceof Uint8Array ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : Buffer.from(String(v), 'utf8'));
const fmtKB = b => `${(b / 1024).toFixed(2)} KiB`;
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));

function parseArgs(argv) {
	const opts = { demo: null, installed: false, json: null, baseline: null, measureOnly: false, verifyTpl: false };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === '--installed') opts.installed = true;
		else if (a === '--measure-only') opts.measureOnly = true;
		else if (a === '--verify-tpl') opts.verifyTpl = true;
		else if ((a === '--demo' || a === '--json' || a === '--baseline') && i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
			opts[a.slice(2)] = argv[++i];
		} else {
			throw new Error(`Invalid or unknown argument: ${a}`);
		}
	}
	if (opts.measureOnly && opts.baseline) throw new Error('--measure-only cannot be combined with --baseline');
	return opts;
}

function resolveEnv(opts) {
	const repoRoot = fs.realpathSync(path.resolve(import.meta.dirname, '../..'));
	const demoDir = fs.realpathSync(path.resolve(opts.demo ?? path.resolve(repoRoot, '../elpis-demo')));
	const demoPkg = path.join(demoDir, 'package.json');
	if (!fs.existsSync(demoPkg)) throw new Error(`Demo package.json not found: ${demoPkg}`);

	const requireDemo = createRequire(demoPkg);
	const resolvedEntry = requireDemo.resolve('xeno');
	const realEntry = fs.realpathSync(resolvedEntry);
	const realXenoRoot = path.dirname(realEntry);
	const demoNmXeno = path.join(demoDir, 'node_modules', 'xeno');

	if (opts.installed) {
		if (!fs.existsSync(demoNmXeno) || fs.lstatSync(demoNmXeno).isSymbolicLink() || fs.lstatSync(resolvedEntry).isSymbolicLink()) {
			throw new Error(`--installed requires a real (non-symlink) node_modules/xeno in ${demoDir}`);
		}
		const expectedEntry = fs.realpathSync(path.join(demoNmXeno, 'index.cjs'));
		if (realEntry !== expectedEntry || realXenoRoot === repoRoot) {
			throw new Error(`--installed must resolve to ${expectedEntry}, got ${realEntry}`);
		}
		if (!fs.existsSync(path.join(realXenoRoot, 'dist/app/vite/config/vite.prod.js'))) {
			throw new Error(`--installed missing compiled dist/ under ${realXenoRoot}`);
		}
	} else if (realXenoRoot !== repoRoot || realEntry !== path.join(repoRoot, 'index.cjs')) {
		throw new Error(`source mode must resolve xeno to ${path.join(repoRoot, 'index.cjs')}, got ${realEntry}`);
	}

	const requireXeno = createRequire(realEntry);
	const xenoVersion = readJson(path.join(realXenoRoot, 'package.json')).version;
	const elpisElementPlus = readJson(requireDemo.resolve('element-plus/package.json')).version;
	const xenoElementPlus = readJson(requireXeno.resolve('element-plus/package.json')).version;
	if (!xenoVersion || !elpisElementPlus || !xenoElementPlus) throw new Error('Failed to resolve xeno or element-plus versions');

	return {
		demoDir,
		requireXeno,
		codeBase: opts.installed ? path.join(realXenoRoot, 'dist') : realXenoRoot,
		codeExt: opts.installed ? '.js' : '.ts',
		meta: { mode: opts.installed ? 'installed' : 'source', nodeVersion: process.version, gzipLevel: GZIP_LEVEL, tplVerified: opts.verifyTpl, xenoVersion, elpisElementPlus, xenoElementPlus }
	};
}

function summarize(fileNames, metrics) {
	const files = fileNames.map(f => {
		const m = metrics.get(f);
		if (!m) throw new Error(`Referenced output missing from bundle: ${f}`);
		return { fileName: f, bytes: m.bytes, gzipBytes: m.gzipBytes };
	});
	return { count: files.length, bytes: files.reduce((s, f) => s + f.bytes, 0), gzipBytes: files.reduce((s, f) => s + f.gzipBytes, 0), files };
}

function analyzeEntry(name, entryChunk, byFile, metrics, monacoChunks, monacoCss) {
	const staticJsList = [];
	const staticCssList = [];
	const staticVisited = new Set();
	const staticAssets = new Set();
	const rootDynamics = new Set();
	let monacoModuleCount = 0;

	const walkStatic = (f) => {
		if (staticVisited.has(f)) return;
		staticVisited.add(f);
		const chunk = byFile.get(f);
		if (!chunk || chunk.type !== 'chunk') throw new Error(`Missing static chunk ${f} imported by ${name}`);
		for (const dep of chunk.imports ?? []) walkStatic(dep);
		staticJsList.push(f);
		for (const css of chunk.viteMetadata?.importedCss ?? []) if (!staticCssList.includes(css)) staticCssList.push(css);
		for (const a of chunk.viteMetadata?.importedAssets ?? []) staticAssets.add(a);
		for (const d of chunk.dynamicImports ?? []) rootDynamics.add(d);
		for (const id of chunk.moduleIds ?? []) if (MONACO_RE.test(id)) monacoModuleCount++;
	};
	walkStatic(entryChunk.fileName);

	const asyncJs = new Set();
	const asyncCss = new Set();
	const asyncVisited = new Set();
	const walkAsync = (f) => {
		if (asyncVisited.has(f) || staticVisited.has(f)) return;
		asyncVisited.add(f);
		const chunk = byFile.get(f);
		if (!chunk || chunk.type !== 'chunk') throw new Error(`Missing async chunk ${f} referenced by ${name}`);
		for (const dep of [...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])]) walkAsync(dep);
		asyncJs.add(f);
		for (const css of chunk.viteMetadata?.importedCss ?? []) if (!staticCssList.includes(css)) asyncCss.add(css);
	};
	for (const d of rootDynamics) walkAsync(d);

	const staticJs = summarize(staticJsList, metrics);
	const staticCss = summarize(staticCssList, metrics);
	const editorCssFiles = staticCssList.filter(c => monacoCss.has(c));
	const workerAssets = [...staticAssets].filter(a => WORKER_RE.test(a));
	return {
		entryChunk: entryChunk.fileName,
		staticJs,
		staticCss,
		staticTotal: { count: staticJs.count + staticCss.count, bytes: staticJs.bytes + staticCss.bytes, gzipBytes: staticJs.gzipBytes + staticCss.gzipBytes },
		asyncJs: summarize([...asyncJs], metrics),
		asyncCss: summarize([...asyncCss], metrics),
		exclusiveEditor: {
			hasMonacoModule: monacoModuleCount > 0,
			monacoModuleCount,
			monacoChunks: staticJsList.filter(f => monacoChunks.has(f)),
			hasEditorCss: editorCssFiles.length > 0,
			editorCssFiles,
			hasWorkerAsset: workerAssets.length > 0,
			workerAssets
		}
	};
}

export async function measureBundle(opts) {
	const env = resolveEnv(opts);
	const prevCwd = process.cwd();
	process.chdir(env.demoDir);
	const warnings = [];
	try {
		const { build, mergeConfig } = await import(pathToFileURL(env.requireXeno.resolve('vite')).href);
		const { baseConfig, allEntries } = await import(pathToFileURL(path.join(env.codeBase, `app/vite/config/vite.base${env.codeExt}`)).href);
		const { default: prodConfig } = await import(pathToFileURL(path.join(env.codeBase, `app/vite/config/vite.prod${env.codeExt}`)).href);

		const merged = mergeConfig(baseConfig, prodConfig);
		const plugins = (merged.plugins ?? []).filter(p => !(p && typeof p === 'object' && 'name' in p && p.name === 'xeno-tpl-plugin'));
		const result = await build({
			configFile: false,
			logLevel: 'silent',
			...merged,
			plugins,
			build: {
				...merged.build,
				write: false,
				rollupOptions: {
					...merged.build?.rollupOptions,
					onwarn(w) { warnings.push({ code: w.code ?? null, message: w.message ?? String(w) }); }
				}
			}
		});

		const outputs = [].concat(result).flatMap(r => r?.output ?? []);
		const byFile = new Map();
		const metrics = new Map();
		const monacoChunks = new Set();
		const monacoCss = new Set();
		for (const o of outputs) {
			const buf = toBuf(o.type === 'chunk' ? o.code : o.source);
			const category = o.type === 'chunk' ? 'js' : o.fileName.endsWith('.css') ? 'css' : WORKER_RE.test(o.fileName) ? 'worker' : 'otherAssets';
			byFile.set(o.fileName, o);
			metrics.set(o.fileName, { fileName: o.fileName, type: o.type, category, bytes: buf.byteLength, gzipBytes: zlib.gzipSync(buf, { level: GZIP_LEVEL }).byteLength, buf });
			if (o.type === 'chunk' && (o.moduleIds ?? []).some(id => MONACO_RE.test(id))) {
				monacoChunks.add(o.fileName);
				for (const css of o.viteMetadata?.importedCss ?? []) monacoCss.add(css);
			}
		}

		const entries = {};
		for (const [name, entryPath] of Object.entries(allEntries)) {
			const entryChunk = outputs.find(o => o.type === 'chunk' && o.isEntry && o.facadeModuleId === entryPath);
			if (!entryChunk) throw new Error(`Entry chunk missing for ${name}`);
			entries[name] = analyzeEntry(name, entryChunk, byFile, metrics, monacoChunks, monacoCss);
		}

		const totals = Object.fromEntries(['allFiles', 'js', 'css', 'worker', 'otherAssets'].map(k => [k, { count: 0, bytes: 0, gzipBytes: 0 }]));
		totals.largestJs = null;
		totals.largestFile = null;
		for (const m of metrics.values()) {
			for (const k of ['allFiles', m.category]) { totals[k].count++; totals[k].bytes += m.bytes; totals[k].gzipBytes += m.gzipBytes; }
			const brief = { fileName: m.fileName, category: m.category, bytes: m.bytes, gzipBytes: m.gzipBytes };
			if (!totals.largestFile || m.bytes > totals.largestFile.bytes) totals.largestFile = brief;
			if (m.type === 'chunk' && (!totals.largestJs || m.bytes > totals.largestJs.bytes)) totals.largestJs = brief;
		}
		return { env, report: { meta: env.meta, entries, totals, warnings }, metrics };
	} finally {
		process.chdir(prevCwd);
	}
}

function verifyDiskDist(demoDir, report, metrics, failures) {
	const distRoot = path.join(demoDir, 'app/public/dist');
	for (const name of ALL_ENTRIES) {
		const e = report.entries[name];
		if (!e) continue;
		const tplPath = path.join(distRoot, `${name}.tpl`);
		if (!fs.existsSync(tplPath)) { failures.push(`Missing template on disk: ${name}.tpl`); continue; }
		const html = fs.readFileSync(tplPath, 'utf8');
		const scripts = [...html.matchAll(/<script\s+type="module"\s+src="\/dist\/prod\/([^"]+)"/g)].map(m => m[1]);
		const cssLinks = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="\/dist\/prod\/([^"]+)"/g)].map(m => m[1]);
		const expectedCss = e.staticCss.files.map(f => f.fileName);
		if (scripts.length !== 1 || scripts[0] !== e.entryChunk) {
			failures.push(`${name}.tpl script mismatch: got [${scripts.join(', ')}], expected [${e.entryChunk}]`);
		}
		if (cssLinks.length !== expectedCss.length || cssLinks.some((c, i) => c !== expectedCss[i])) {
			failures.push(`${name}.tpl CSS order/duplicate mismatch: got [${cssLinks.join(', ')}], expected [${expectedCss.join(', ')}]`);
		}
	}
	for (const [fileName, m] of metrics) {
		const diskPath = path.join(distRoot, 'prod', fileName);
		if (!fs.existsSync(diskPath)) failures.push(`Missing build output on disk: prod/${fileName}`);
		else if (Buffer.compare(fs.readFileSync(diskPath), m.buf) !== 0) failures.push(`Disk bytes differ from build output: prod/${fileName}`);
	}
}

function validateBaseline(report, base, failures) {
	if (!base || typeof base !== 'object' || Array.isArray(base) || !base.meta || !base.entries) {
		failures.push('Baseline JSON missing required meta or entries');
		return null;
	}
	if ('passed' in base && base.passed !== true) {
		failures.push('Baseline JSON has passed !== true; refusing failed report as baseline');
	}
	for (const key of ['mode', 'nodeVersion', 'gzipLevel', 'elpisElementPlus', 'xenoElementPlus']) {
		if (base.meta[key] !== report.meta[key]) failures.push(`Baseline meta.${key} mismatch: baseline=${base.meta[key]} vs current=${report.meta[key]}`);
	}
	const cmp = {};
	for (const name of ALL_ENTRIES) {
		const b = base.entries[name]?.staticTotal;
		const c = report.entries[name]?.staticTotal;
		if (!b || !isPosInt(b.bytes) || !isPosInt(b.gzipBytes)) { failures.push(`Baseline missing valid positive integer staticTotal for ${name}`); continue; }
		if (!c || !isPosInt(c.bytes) || !isPosInt(c.gzipBytes)) { failures.push(`Current report missing valid positive integer staticTotal for ${name}`); continue; }
		cmp[name] = {
			baselineBytes: b.bytes,
			candidateBytes: c.bytes,
			baselineGzipBytes: b.gzipBytes,
			candidateGzipBytes: c.gzipBytes,
			gzipReductionPct: Number((((b.gzipBytes - c.gzipBytes) / b.gzipBytes) * 100).toFixed(2))
		};
		if (NON_EDITOR.includes(name) && 2 * c.gzipBytes > b.gzipBytes) {
			failures.push(`${name} gzip not reduced by >= 50%: 2 * ${c.gzipBytes} > ${b.gzipBytes}`);
		}
	}
	return cmp;
}

function validate(report, env, metrics, opts, base) {
	const failures = [];
	for (const name of ALL_ENTRIES) {
		const e = report.entries[name];
		if (!e) failures.push(`Missing required entry: ${name}`);
		else if (!isPosInt(e.staticJs.bytes) || !isPosInt(e.staticCss.bytes) || !isPosInt(e.staticTotal.gzipBytes)) {
			failures.push(`${name} has non-positive static JS/CSS bytes`);
		}
	}
	if (report.entries[EDITOR] && !report.entries[EDITOR].exclusiveEditor.hasMonacoModule) failures.push(`${EDITOR} missing monaco-editor modules`);
	if (opts.verifyTpl) verifyDiskDist(env.demoDir, report, metrics, failures);
	if (!opts.measureOnly) {
		for (const name of NON_EDITOR) {
			const ed = report.entries[name]?.exclusiveEditor;
			if (!ed) continue;
			if (ed.hasMonacoModule) failures.push(`${name} statically pulls ${ed.monacoModuleCount} monaco module(s)`);
			if (ed.hasEditorCss) failures.push(`${name} statically pulls editor CSS: ${ed.editorCssFiles.join(', ')}`);
			if (ed.hasWorkerAsset) failures.push(`${name} statically references worker asset: ${ed.workerAssets.join(', ')}`);
		}
		for (const w of report.warnings) if (/Circular chunk/i.test(w.message)) failures.push(`Circular chunk warning: ${w.message}`);
	}
	return { failures, comparison: opts.baseline !== null ? validateBaseline(report, base, failures) : null };
}

function printSummary(report, cmp, failures) {
	const m = report.meta;
	console.log(`=== Part8 Static Bundle Check (${m.mode}, xeno ${m.xenoVersion}, Node ${m.nodeVersion}, gzip=${m.gzipLevel}, tplVerified=${m.tplVerified}) ===`);
	console.log(`Element Plus: demo=${m.elpisElementPlus}, xeno=${m.xenoElementPlus}`);
	for (const name of ALL_ENTRIES) {
		const e = report.entries[name];
		if (!e) continue;
		const delta = cmp?.[name] ? ` | vs base gz -${cmp[name].gzipReductionPct}%` : '';
		console.log(`  ${name}: static JS ${e.staticJs.count} (${fmtKB(e.staticJs.bytes)} / gz ${fmtKB(e.staticJs.gzipBytes)}), CSS ${e.staticCss.count} (${fmtKB(e.staticCss.bytes)} / gz ${fmtKB(e.staticCss.gzipBytes)}), async JS ${e.asyncJs.count} (${fmtKB(e.asyncJs.bytes)}), CSS ${e.asyncCss.count} | monaco=${e.exclusiveEditor.hasMonacoModule}${delta}`);
	}
	const t = report.totals;
	console.log(`Totals (${t.allFiles.count} files): ${fmtKB(t.allFiles.bytes)} (gz ${fmtKB(t.allFiles.gzipBytes)}) | JS ${t.js.count} (${fmtKB(t.js.bytes)}) | CSS ${t.css.count} (${fmtKB(t.css.bytes)}) | Worker ${t.worker.count} (${fmtKB(t.worker.bytes)}) | Other ${t.otherAssets.count} (${fmtKB(t.otherAssets.bytes)})`);
	console.log(`Largest JS: ${t.largestJs?.fileName} (${fmtKB(t.largestJs?.bytes ?? 0)}) | Largest File: ${t.largestFile?.fileName} (${fmtKB(t.largestFile?.bytes ?? 0)})`);
	if (failures.length) console.log('FAILURES:\n' + failures.map(f => `  - ${f}`).join('\n'));
}

async function main() {
	const opts = parseArgs(process.argv.slice(2));
	const { env, report, metrics } = await measureBundle(opts);
	const base = opts.baseline !== null ? readJson(path.resolve(opts.baseline)) : null;
	const { failures, comparison } = validate(report, env, metrics, opts, base);
	if (opts.json) {
		const outPath = path.resolve(opts.json);
		fs.mkdirSync(path.dirname(outPath), { recursive: true });
		const payload = { ...report, ...(comparison ? { comparison } : {}), passed: failures.length === 0, failures };
		fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
	}
	printSummary(report, comparison, failures);
	if (failures.length) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch(err => {
		console.error(err?.stack || err?.message || String(err));
		process.exitCode = 1;
	});
}
