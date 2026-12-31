#!/usr/bin/env node
// Part8 浏览器真实请求测量与页面验收脚本（T37 基线 / T40 验收对照）。
// 用法：node sdd/part8-deps-bundle/browser.mjs [--installed] [--demo <dir>] [--out <file>] [--baseline <file>] [--compare-known-demo-errors]
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { mock } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

const GZIP_LEVEL = 9;
const MIN_REDUCTION = 0.5;
const PROD_PREFIX = '/dist/prod/';
const NORMALIZE_PATH = '/static/normalize.css';
const PAGE_IDS = ['login', 'project-list', 'agent', 'demo'];
const NON_DEMO_PAGES = ['login', 'project-list', 'agent'];
const JS_MARKERS = ['MonacoEnvironment', 'monaco-editor', 'vs/editor/editor.main', 'monaco-editor-vue3'];
const CSS_MARKERS = ['.monaco-editor', 'codicon'];
const KNOWN_DEMO_ERRORS = [
	/^Cannot read properties of null \(reading 'postMessage'\)(\n\nTypeError: Cannot read properties of null \(reading 'postMessage'\))?$/,
	/^FAILED to post message to worker(\n\nError: FAILED to post message to worker)?$/,
	/^Cannot set properties of null \(setting 'onmessage'\)(\n\nTypeError: Cannot set properties of null \(setting 'onmessage'\))?$/,
];
const WORKER_BOUNDARY = '监听 page.on("worker")、context.on("serviceworker") 与同源 HTTP 响应（含 resourceType==="worker" 及 *worker*.js）；blob:/data: 内联 Worker 无独立 HTTP 响应但会在 workerEvents 留痕；elpis-demo/app/pages/demo/demo.vue 将 MonacoEnvironment.getWorker 设为 null，Monaco 在主线程降级运行。';

const gzipCache = new Map();
const gzipBytes = (key, buf) => gzipCache.get(key) ?? gzipCache.set(key, gzipSync(buf, { level: GZIP_LEVEL }).length).get(key);
const isKnownDemoError = msg => typeof msg === 'string' && KNOWN_DEMO_ERRORS.some(re => re.test(msg));
const countBy = list => list.reduce((acc, m) => ((acc[m] = (acc[m] || 0) + 1), acc), {});
const formatKiB = b => (b / 1024).toFixed(2) + ' KiB';

function readPkgVersion(pkgPath) {
	const ver = JSON.parse(readFileSync(pkgPath, 'utf8')).version;
	assert.ok(typeof ver === 'string' && ver.length > 0, `无法读取包版本: ${pkgPath}`);
	return ver;
}

export function evaluateKnownDemoErrors(baselineErrors, currentErrors) {
	const nonPage = e => Object.entries(e).reduce((s, [k, v]) => s + (k !== 'pageErrors' && Array.isArray(v) ? v.length : 0), 0);
	const issues = [];
	if (nonPage(baselineErrors) > 0) issues.push('基线 demo 含非 pageerror 错误，无法启用已知错误比对');
	if (nonPage(currentErrors) > 0) issues.push('当前 demo 含非 pageerror 错误');
	const baseList = Array.isArray(baselineErrors.pageErrors) ? baselineErrors.pageErrors : [];
	const currList = Array.isArray(currentErrors.pageErrors) ? currentErrors.pageErrors : [];
	for (const msg of baseList) {
		if (!isKnownDemoError(msg)) issues.push(`基线 demo 含非 Monaco getWorker 已知错误: ${msg}`);
	}
	const baseCounts = countBy(baseList);
	const currCounts = countBy(currList);
	const added = [], increased = [], removed = [];
	for (const message of new Set([...Object.keys(baseCounts), ...Object.keys(currCounts)])) {
		const b = baseCounts[message] || 0, c = currCounts[message] || 0;
		if (c > 0 && !isKnownDemoError(message)) added.push({ message, count: c, reason: 'not-known-monaco-getworker' });
		else if (c > 0 && b === 0) added.push({ message, count: c, reason: 'absent-in-baseline' });
		else if (c > b) increased.push({ message, baseline: b, current: c });
		else if (c < b) removed.push({ message, baseline: b, current: c });
	}
	if (added.length) issues.push(`当前 demo 新增 ${added.length} 类未在基线出现的 pageerror`);
	if (increased.length) issues.push(`当前 demo 有 ${increased.length} 类既有 pageerror 次数增多`);
	return { passed: issues.length === 0, baselineTotal: baseList.length, currentTotal: currList.length, baselineCounts: baseCounts, currentCounts: currCounts, added, increased, removed, issues };
}

export function validateBaseline(baseline, currentMeta) {
	if (!baseline || baseline.schemaVersion !== 1 || typeof baseline.meta !== 'object' || typeof baseline.pages !== 'object') {
		return ['基线 JSON 结构非法（缺少 schemaVersion=1 / meta / pages）'];
	}
	const failures = [];
	for (const f of ['mode', 'nodeVersion', 'gzipLevel', 'chromeVersion', 'demoElementPlusVersion', 'xenoElementPlusVersion']) {
		const bv = baseline.meta[f];
		if (bv === undefined || bv === null || bv === '' || bv === 'unknown') failures.push(`基线 meta.${f} 缺失或无效: ${JSON.stringify(bv)}`);
		else if (bv !== currentMeta[f]) failures.push(`基线 meta.${f} 不一致: baseline=${JSON.stringify(bv)}, current=${JSON.stringify(currentMeta[f])}`);
	}
	for (const id of PAGE_IDS) {
		const p = baseline.pages[id];
		if (!p?.totals || !p?.errors) { failures.push(`基线缺少页面或结构不完整: ${id}`); continue; }
		for (const k of ['jsCssGzipBytes', 'jsCssRawBytes', 'jsCount', 'cssCount']) {
			if (!Number.isFinite(p.totals[k]) || p.totals[k] <= 0) failures.push(`基线 ${id}.totals.${k} 须为正数: ${JSON.stringify(p.totals[k])}`);
		}
		if (id !== 'demo' && p.errors.totalCount > 0) failures.push(`基线非 demo 页面 ${id} 存在 ${p.errors.totalCount} 条错误`);
	}
	return failures;
}

export function compareWithBaseline(report, baseline, { compareKnownDemoErrors = false } = {}) {
	const failures = validateBaseline(baseline, report.meta);
	const pages = [];
	let knownDemoErrors = null;
	if (!failures.length) {
		for (const id of NON_DEMO_PAGES) {
			const baseGzip = baseline.pages[id].totals.jsCssGzipBytes;
			const curr = report.pages[id];
			const currGzip = curr.totals.jsCssGzipBytes;
			const reduction = (baseGzip - currGzip) / baseGzip;
			const gzipPass = reduction >= MIN_REDUCTION;
			const noEditorPass = !curr.editorPreload.detected;
			pages.push({
				id, baselineJsCssGzipBytes: baseGzip, currentJsCssGzipBytes: currGzip,
				reductionRatio: Number(reduction.toFixed(6)), reductionPercent: Number((reduction * 100).toFixed(2)),
				gzipPass, noEditorPass, editorPreload: curr.editorPreload,
			});
			if (!gzipPass) failures.push(`${id}: JS+CSS gzip 降幅 ${(reduction * 100).toFixed(2)}% < 50% (${baseGzip}B -> ${currGzip}B)`);
			if (!noEditorPass) failures.push(`${id}: 检测到编辑器预载或 Worker (${JSON.stringify(curr.editorPreload)})`);
		}
		const demoCurr = report.pages.demo;
		if (!demoCurr.editorPreload.jsMarkers.length || !demoCurr.editorPreload.cssMarkers.length) {
			failures.push(`demo: 未同时检测到 Monaco JS 与 CSS 标志 (${JSON.stringify(demoCurr.editorPreload)})`);
		}
		if (!demoCurr.checks?.editorInteractive) failures.push('demo: 编辑器交互输入校验未通过');
		if (compareKnownDemoErrors) {
			knownDemoErrors = evaluateKnownDemoErrors(baseline.pages.demo.errors, demoCurr.errors);
			if (!knownDemoErrors.passed) failures.push(...knownDemoErrors.issues);
		}
		for (const id of PAGE_IDS) {
			const errCount = report.pages[id].errors.totalCount;
			if (errCount > 0 && !(id === 'demo' && compareKnownDemoErrors && knownDemoErrors?.passed)) {
				failures.push(`${id}: 存在 ${errCount} 条未放行的页面/资源错误`);
			}
		}
	}
	return {
		baselineTimestamp: baseline?.meta?.timestamp ?? null, minReduction: MIN_REDUCTION,
		compareKnownDemoErrors, passed: failures.length === 0, pages, knownDemoErrors, failures,
	};
}

const PAGES = [
	{
		id: 'login', path: '/view/auth/login', expectedPathname: '/view/auth/login', auth: false,
		async verify(page) {
			for (const s of ['input[placeholder="请输入账号"]', 'input[placeholder="请输入密码"]', 'button.login-btn']) {
				await page.locator(s).waitFor({ state: 'visible' });
			}
			const style = await page.evaluate(() => {
				const btn = document.querySelector('button.login-btn');
				const pr = document.querySelector('.main-panel')?.getBoundingClientRect();
				const br = btn?.getBoundingClientRect();
				return { panelWidth: pr?.width ?? 0, btnWidth: br?.width ?? 0, btnHeight: br?.height ?? 0, btnBg: btn ? getComputedStyle(btn).backgroundColor : '', hasElPrimary: btn?.classList.contains('el-button--primary') ?? false };
			});
			assert.ok(style.panelWidth >= 400 && style.btnWidth > 100 && style.btnHeight > 20 && style.hasElPrimary && style.btnBg !== 'rgba(0, 0, 0, 0)', `登录页样式异常: ${JSON.stringify(style)}`);
			return { usable: true, styleOk: true, details: style };
		},
	},
	{
		id: 'project-list', path: '/view/project-list', expectedPathname: '/view/project-list', auth: true,
		async verify(page) {
			await page.getByText('elpis 项目列表').waitFor({ state: 'visible' });
			await page.locator('.project-card').first().waitFor({ state: 'visible' });
			const projectCardCount = await page.locator('.project-card').count();
			const style = await page.evaluate(() => {
				const card = document.querySelector('.project-card');
				const r = card?.getBoundingClientRect();
				return { cardWidth: r?.width ?? 0, cardHeight: r?.height ?? 0, hasElCard: card?.classList.contains('el-card') ?? false };
			});
			assert.ok(projectCardCount >= 1 && style.cardWidth >= 200 && style.cardHeight >= 80 && style.hasElCard, `项目列表样式异常: ${JSON.stringify({ projectCardCount, ...style })}`);
			return { usable: true, styleOk: true, details: { projectCardCount, ...style } };
		},
	},
	{
		id: 'agent', path: '/view/dashboard/agent?proj_key=lab&key=review-assistant-chat', expectedPathname: '/view/dashboard/agent', auth: true,
		async verify(page) {
			await page.getByLabel('输入问题').waitFor({ state: 'visible' });
			assert.equal(await page.locator('main.agent-dashboard > p[role="alert"]').count(), 0, 'Agent 页面出现菜单配置告警');
			const heading = (await page.locator('main.agent-dashboard h1').textContent())?.trim() ?? '';
			const style = await page.evaluate(() => {
				const main = document.querySelector('main.agent-dashboard');
				const mr = main?.getBoundingClientRect();
				const fr = document.querySelector('[aria-label="输入问题"], textarea, input')?.getBoundingClientRect();
				return { mainHeight: mr?.height ?? 0, mainBg: main ? getComputedStyle(main).backgroundColor : '', inputWidth: fr?.width ?? 0, inputHeight: fr?.height ?? 0 };
			});
			assert.ok(heading && style.inputWidth > 100 && style.inputHeight > 20 && style.mainHeight >= 300 && style.mainBg !== 'rgba(0, 0, 0, 0)', `Agent 页面异常: ${JSON.stringify({ heading, ...style })}`);
			return { usable: true, styleOk: true, details: { heading, ...style } };
		},
	},
	{
		id: 'demo', path: '/view/demo', expectedPathname: '/view/demo', auth: true,
		async verify(page) {
			await page.getByText('动态组件生成器').waitFor({ state: 'visible' });
			const viewLines = page.locator('.monaco-editor .view-lines');
			for (const loc of [viewLines, page.locator('.right-panel .el-table'), page.locator('.right-panel .el-form')]) {
				await loc.waitFor({ state: 'visible' });
			}
			assert.equal(await page.locator('.empty-state-mini').count(), 0, 'demo 右侧仍有空状态占位');
			const style = await page.evaluate(() => {
				const ed = document.querySelector('.monaco-editor')?.getBoundingClientRect();
				const l = document.querySelector('.left-panel')?.getBoundingClientRect();
				const r = document.querySelector('.right-panel')?.getBoundingClientRect();
				return { editorWidth: ed?.width ?? 0, editorHeight: ed?.height ?? 0, sideBySide: Boolean(l && r && l.right <= r.left + 2) };
			});
			assert.ok(style.editorWidth > 200 && style.editorHeight > 200 && style.sideBySide, `demo 样式异常: ${JSON.stringify(style)}`);
			await viewLines.click({ position: { x: 20, y: 10 } });
			await page.keyboard.type('x');
			await page.locator('.error-message .el-alert').filter({ hasText: '解析错误' }).waitFor({ state: 'visible' });
			await page.keyboard.press('Backspace');
			await page.locator('.error-message').waitFor({ state: 'hidden' });
			return { usable: true, styleOk: true, editorInteractive: true, details: style };
		},
	},
];

async function measurePage(browser, env, authCookie, prodDir, normalizeCssPath, pageDef) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 930 } });
	const errors = {
		pageErrors: [], consoleErrors: [], failedRequests: [], httpErrors: [],
		externalRequests: [], devAssetRequests: [], unexpectedStaticAssets: [],
		missingFiles: [], bodyErrors: [], emptyFiles: [], brokenImages: [],
	};
	const buckets = { js: new Map(), css: new Map(), workers: new Map(), otherProdAssets: new Map() };
	const excludedRequests = [], workerEvents = [], pending = [];

	try {
		if (pageDef.auth) await context.addCookies([{ ...authCookie, url: env.origin }]);
		await context.route('**/*', route => {
			const url = route.request().url();
			if (url.startsWith('data:') || url.startsWith('blob:') || new URL(url).origin === env.origin) return route.continue();
			errors.externalRequests.push({ url, resourceType: route.request().resourceType(), blocked: true });
			return route.abort('blockedbyclient');
		});
		const page = await context.newPage();
		page.setDefaultTimeout(15000);
		await (await context.newCDPSession(page)).send('Network.setCacheDisabled', { cacheDisabled: true });

		page.on('pageerror', err => errors.pageErrors.push(String(err.message || err)));
		page.on('console', msg => { if (msg.type() === 'error') errors.consoleErrors.push(msg.text()); });
		context.on('requestfailed', req => {
			if (req.failure()?.errorText === 'net::ERR_BLOCKED_BY_CLIENT' && !req.url().startsWith(env.origin)) return;
			errors.failedRequests.push({ url: req.url(), resourceType: req.resourceType(), errorText: req.failure()?.errorText ?? 'unknown' });
		});
		page.on('worker', w => workerEvents.push({ kind: 'worker', url: w.url() }));
		context.on('serviceworker', w => workerEvents.push({ kind: 'serviceworker', url: w.url() }));

		const recordAsset = (res, kind, key, localPath, status) => {
			pending.push((async () => {
				let bodyBuf;
				try { bodyBuf = await res.body(); } catch (err) { errors.bodyErrors.push({ path: key, error: String(err.message || err) }); return; }
				if (!existsSync(localPath)) { errors.missingFiles.push(key); return; }
				const localBuf = readFileSync(localPath);
				if (!localBuf.length || !bodyBuf.length) errors.emptyFiles.push(key);
				if (Buffer.compare(bodyBuf, localBuf) !== 0) {
					errors.bodyErrors.push({ path: key, error: `响应体与本地产物不一致 (response=${bodyBuf.length}B, local=${localBuf.length}B)` });
				}
				const prev = buckets[kind].get(key);
				if (prev) prev.requestCount++;
				else buckets[kind].set(key, { path: key, rawBytes: Buffer.byteLength(localBuf), gzipBytes: gzipBytes(key, localBuf), status, requestCount: 1, buf: localBuf });
			})());
		};

		context.on('response', res => {
			const url = res.url();
			if (url.startsWith('data:') || url.startsWith('blob:')) return;
			const { origin, pathname } = new URL(url);
			const resourceType = res.request().resourceType(), status = res.status();
			if (origin !== env.origin) { errors.externalRequests.push({ url, status, resourceType }); return; }
			if (pathname.startsWith('/dist/dev/') || pathname.includes('/@vite/') || pathname.includes('/@fs/')) {
				errors.devAssetRequests.push({ url, status, resourceType }); return;
			}
			if (status >= 400) { errors.httpErrors.push({ url, status, resourceType }); return; }
			if (pathname === NORMALIZE_PATH) {
				recordAsset(res, 'css', NORMALIZE_PATH, normalizeCssPath, status);
				return;
			}
			if (!pathname.startsWith(PROD_PREFIX)) {
				if (resourceType === 'script' || resourceType === 'stylesheet' || resourceType === 'worker') {
					errors.unexpectedStaticAssets.push({ path: pathname, status, resourceType });
				} else {
					const reason = pathname.startsWith('/view/') ? 'html-document' : pathname.startsWith('/api/') ? 'api' : 'static-public';
					excludedRequests.push({ path: pathname, status, resourceType, reason });
				}
				return;
			}
			const rel = pathname.slice(PROD_PREFIX.length);
			const kind = (resourceType === 'worker' || /(^|\/).*worker.*\.m?js$/i.test(rel)) ? 'workers'
				: /\.m?js$/i.test(rel) ? 'js' : /\.css$/i.test(rel) ? 'css' : 'otherProdAssets';
			recordAsset(res, kind, rel, join(prodDir, rel), status);
		});

		const t0 = performance.now();
		await page.goto(env.origin + pageDef.path, { waitUntil: 'networkidle' });
		const loadMs = Math.round(performance.now() - t0);
		const finalUrl = new URL(page.url());
		assert.equal(finalUrl.pathname, pageDef.expectedPathname, `页面 ${pageDef.id} 意外跳转至 ${finalUrl.pathname}${finalUrl.search}`);

		const tVerify = performance.now();
		const checks = await pageDef.verify(page);
		await page.waitForLoadState('networkidle');
		const images = await page.evaluate(() => [...document.querySelectorAll('img[src]')]
			.filter(img => img.getAttribute('src')?.trim() && (img.getBoundingClientRect().width > 0 || img.getBoundingClientRect().height > 0))
			.map(img => ({ src: img.getAttribute('src') || '', complete: img.complete, naturalWidth: img.naturalWidth })));
		for (const img of images) {
			if (!img.complete || img.naturalWidth <= 0) errors.brokenImages.push(img);
		}
		checks.checkedImages = images.length;
		const verifyMs = Math.round(performance.now() - tVerify);
		await Promise.all(pending);

		const summarize = (map, markers) => {
			const matched = new Set();
			const files = [...map.keys()].sort().map(rel => {
				const { buf, ...item } = map.get(rel);
				if (!markers) return item;
				const text = buf.toString('utf8');
				const editorMarkers = markers.filter(m => text.includes(m));
				editorMarkers.forEach(m => matched.add(m));
				return { ...item, editorMarkers };
			});
			return { files, matched: [...matched], rawBytes: files.reduce((s, f) => s + f.rawBytes, 0), gzipBytes: files.reduce((s, f) => s + f.gzipBytes, 0) };
		};
		const js = summarize(buckets.js, JS_MARKERS), css = summarize(buckets.css, CSS_MARKERS);
		const workers = summarize(buckets.workers, JS_MARKERS), other = summarize(buckets.otherProdAssets, null);
		if (!js.files.length) errors.emptyFiles.push('no-prod-js-loaded');
		if (!css.files.length) errors.emptyFiles.push('no-prod-css-loaded');

		const fontFiles = other.files.filter(f => /codicon/i.test(f.path)).map(f => f.path);
		const editorPreload = {
			detected: Boolean(js.matched.length || css.matched.length || workers.files.length || workerEvents.length || fontFiles.length),
			jsMarkers: js.matched, cssMarkers: css.matched,
			workerFiles: workers.files.map(f => f.path), workerEvents: workerEvents.map(e => e.url), fontFiles,
		};
		const totalCount = Object.values(errors).reduce((s, a) => s + a.length, 0);
		return {
			id: pageDef.id, path: pageDef.path, finalPath: finalUrl.pathname + finalUrl.search, auth: pageDef.auth,
			checks, timing: { loadMs, verifyMs },
			totals: {
				jsCount: js.files.length, cssCount: css.files.length, jsCssCount: js.files.length + css.files.length,
				jsRawBytes: js.rawBytes, jsGzipBytes: js.gzipBytes, cssRawBytes: css.rawBytes, cssGzipBytes: css.gzipBytes,
				jsCssRawBytes: js.rawBytes + css.rawBytes, jsCssGzipBytes: js.gzipBytes + css.gzipBytes,
				workerCount: workers.files.length, workerRawBytes: workers.rawBytes, workerGzipBytes: workers.gzipBytes,
				otherProdAssetCount: other.files.length, otherProdAssetRawBytes: other.rawBytes, otherProdAssetGzipBytes: other.gzipBytes,
			},
			editorPreload,
			files: { js: js.files, css: css.files, workers: workers.files, otherProdAssets: other.files },
			workerEvents, excludedRequests, errors: { ...errors, totalCount },
		};
	} finally {
		await context.close();
	}
}

function printSummary(report) {
	const m = report.meta;
	console.log(`\n[Part8 Browser] mode=${m.mode} node=${m.nodeVersion} chrome=${m.chromeVersion} gzipLevel=${m.gzipLevel}`);
	console.log(`  xeno=${m.xenoVersion} (${m.xenoEntry})  element-plus: demo=${m.demoElementPlusVersion} xeno=${m.xenoElementPlusVersion}`);
	console.log('\nPages (prod JS+CSS per-file gzip sum, workers listed separately):');
	for (const p of Object.values(report.pages)) {
		const t = p.totals;
		console.log(`  ${p.id.padEnd(13)} files=${String(t.jsCssCount).padStart(2)} (js:${t.jsCount} css:${t.cssCount} worker:${t.workerCount})  raw=${formatKiB(t.jsCssRawBytes).padStart(11)}  gzip=${formatKiB(t.jsCssGzipBytes).padStart(11)}  editor=${p.editorPreload.detected ? 'YES' : 'NO '}  load=${p.timing.loadMs}ms  errors=${p.errors.totalCount}`);
	}
	const cmp = report.comparison;
	if (!cmp) return;
	console.log('\nBaseline comparison (threshold >= 50%):');
	for (const c of cmp.pages) {
		console.log(`  ${c.id.padEnd(13)} ${formatKiB(c.baselineJsCssGzipBytes).padStart(11)} -> ${formatKiB(c.currentJsCssGzipBytes).padStart(11)}  (${c.reductionPercent >= 0 ? '-' : '+'}${Math.abs(c.reductionPercent).toFixed(2)}%)  gzip=${c.gzipPass ? 'PASS' : 'FAIL'}  noEditor=${c.noEditorPass ? 'PASS' : 'FAIL'}`);
	}
	if (cmp.knownDemoErrors) {
		const k = cmp.knownDemoErrors;
		console.warn('\n================ [NOTICE: DEMO PRE-EXISTING ERRORS] ================');
		console.warn(`  demo 仍存在 ${k.currentTotal} 条既有 Monaco getWorker pageerror（基线 ${k.baselineTotal} 条，未新增/未增多: ${k.passed ? 'OK' : 'FAIL'}）`);
		console.warn(`  diff: added=${k.added.length} increased=${k.increased.length} removed=${k.removed.length}（严禁解读为无报错）`);
		console.warn('====================================================================');
	}
	if (cmp.failures.length) {
		console.error('\nComparison failures:');
		for (const f of cmp.failures) console.error('  - ' + f);
	}
}

async function main() {
	const { values } = parseArgs({
		options: {
			installed: { type: 'boolean', default: false }, out: { type: 'string' }, baseline: { type: 'string' },
			'compare-known-demo-errors': { type: 'boolean', default: false }, demo: { type: 'string' }, help: { type: 'boolean', default: false },
		},
		strict: true,
	});
	if (values.help) {
		console.log('Usage: node sdd/part8-deps-bundle/browser.mjs [--installed] [--demo <dir>] [--out <file>] [--baseline <file>] [--compare-known-demo-errors]');
		return;
	}
	assert.ok(!values['compare-known-demo-errors'] || values.baseline, '--compare-known-demo-errors 必须同时配合 --baseline 使用');
	const outPath = values.out ? resolve(values.out) : null;
	const baselinePath = values.baseline ? resolve(values.baseline) : null;

	const demoDir = realpathSync(values.demo ? resolve(values.demo) : resolve(import.meta.dirname, '../../../elpis-demo'));
	const requireDemo = createRequire(join(demoDir, 'package.json'));
	const resolvedXeno = realpathSync(requireDemo.resolve('xeno'));
	const installedDir = join(demoDir, 'node_modules/xeno');
	const expectedRoot = values.installed
		? (assert.ok(existsSync(installedDir) && !lstatSync(installedDir).isSymbolicLink(), `--installed 要求 ${installedDir} 存在且非软链接`), realpathSync(installedDir))
		: realpathSync(resolve(import.meta.dirname, '../..'));
	assert.equal(resolvedXeno, realpathSync(join(expectedRoot, 'index.cjs')), `xeno 入口解析不符: ${resolvedXeno}`);

	const distDir = join(demoDir, 'app/public/dist');
	const prodDir = join(distDir, 'prod');
	assert.ok(existsSync(prodDir) && statSync(prodDir).isDirectory(), `缺少生产构建目录: ${prodDir}`);
	for (const name of ['entry.auth.tpl', 'entry.project-list.tpl', 'entry.dashboard.tpl', 'entry.demo.tpl']) {
		const html = readFileSync(join(distDir, name), 'utf8');
		assert.ok(!html.includes('/dist/dev/') && !html.includes('@vite/client') && html.includes(PROD_PREFIX), `模板 ${name} 非有效生产模板`);
	}

	process.chdir(demoDir);
	process.env._ENV = 'local';
	const cleanups = [];
	const { application } = await import(join(demoDir, 'test/helpers/application.mjs'));
	const { chromium } = requireDemo('playwright-core');
	let browser;
	try {
		const env = await application({ mock, after(fn) { cleanups.push(fn); } });
		const loaded = new Set(Object.keys(requireDemo.cache).filter(existsSync).map(p => realpathSync(p)));
		const expectedRuntime = realpathSync(join(expectedRoot, values.installed ? 'dist/xeno.js' : 'xeno.ts'));
		assert.ok(loaded.has(expectedRuntime), `实际运行的 xeno 入口不符，未加载 ${expectedRuntime}`);
		if (values.installed) {
			const srcEntry = join(expectedRoot, 'xeno.ts');
			assert.ok(!existsSync(srcEntry) || !loaded.has(realpathSync(srcEntry)), '--installed 模式不应加载源码 xeno.ts');
		}
		const reader = await env.login('reader');
		const rawCookie = (await reader('/api/auth/login', { username: 'reader', password: 'test-only' })).headers.get('set-cookie')?.split(';')[0] ?? '';
		const eq = rawCookie.indexOf('=');
		assert.ok(eq > 0, '无法获取测试登录 cookie');
		const authCookie = { name: rawCookie.slice(0, eq), value: rawCookie.slice(eq + 1) };

		browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
		const chromeVersion = browser.version();
		assert.ok(typeof chromeVersion === 'string' && chromeVersion.length > 0, '无法获取 Chrome 版本');

		const normalizeCssPath = join(expectedRoot, 'app/public/static/normalize.css');
		const pages = {};
		for (const pageDef of PAGES) pages[pageDef.id] = await measurePage(browser, env, authCookie, prodDir, normalizeCssPath, pageDef);

		const report = {
			schemaVersion: 1,
			meta: {
				timestamp: new Date().toISOString(), mode: values.installed ? 'installed' : 'source',
				nodeVersion: process.version, chromeVersion, gzipLevel: GZIP_LEVEL, demoDir, xenoEntry: resolvedXeno,
				xenoVersion: readPkgVersion(join(expectedRoot, 'package.json')),
				demoElementPlusVersion: readPkgVersion(requireDemo.resolve('element-plus/package.json')),
				xenoElementPlusVersion: readPkgVersion(createRequire(resolvedXeno).resolve('element-plus/package.json')),
				workerCaptureBoundary: WORKER_BOUNDARY,
			},
			pages,
		};
		if (baselinePath) {
			const base = JSON.parse(readFileSync(baselinePath, 'utf8'));
			report.comparison = compareWithBaseline(report, base, { compareKnownDemoErrors: values['compare-known-demo-errors'] });
		}
		if (outPath) {
			mkdirSync(dirname(outPath), { recursive: true });
			writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
		}
		printSummary(report);

		let hasBlockingError = false;
		for (const p of Object.values(pages)) {
			if (p.errors.totalCount === 0) continue;
			const allowed = p.id === 'demo' && values['compare-known-demo-errors'] && report.comparison?.knownDemoErrors?.passed;
			console.error(`\n[${allowed ? 'KNOWN DEMO ERRORS' : 'PAGE/RESOURCE ERRORS'}] ${p.id}: ${JSON.stringify(p.errors)}`);
			if (!allowed) hasBlockingError = true;
		}
		if (hasBlockingError || (report.comparison && !report.comparison.passed)) process.exitCode = 1;
	} finally {
		if (browser) await browser.close();
		for (const fn of cleanups.reverse()) await fn();
	}
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
	main().catch(err => { console.error(err); process.exitCode = 1; });
}
