const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { build } = require('vite');
const vuePlugin = require('@vitejs/plugin-vue');

const xenoRoot = path.resolve(__dirname, '../..');
const dateRangeDir = path.join(xenoRoot, 'app/pages/widgets/schema-search-bar/complex-view/date-range');
const dateRangeVuePath = path.join(dateRangeDir, 'date-range.vue');
const formatDatePath = path.join(dateRangeDir, 'format-date.js');

async function loadCompiledDateRange() {
	const vueEsmUrl = pathToFileURL(require.resolve('vue/dist/vue.runtime.esm-bundler.js')).href;
	const output = await build({
		configFile: false,
		root: xenoRoot,
		publicDir: false,
		plugins: [ vuePlugin() ],
		logLevel: 'silent',
		build: {
			write: false,
			minify: false,
			lib: {
				entry: dateRangeVuePath,
				formats: [ 'es' ],
				fileName: () => 'date-range.mjs'
			},
			rollupOptions: {
				external: [ 'vue' ],
				output: {
					paths: { vue: vueEsmUrl }
				}
			}
		}
	});

	const outputs = Array.isArray(output) ? output : [ output ];
	const entryChunk = outputs.flatMap(item => item.output).find(item => item.type === 'chunk');
	assert.ok(entryChunk, 'expected built JS chunk for date-range');

	const moduleUrl = `data:text/javascript;base64,${Buffer.from(entryChunk.code, 'utf8').toString('base64')}`;
	const [ vueRuntime, compMod ] = await Promise.all([
		import(vueEsmUrl),
		import(moduleUrl)
	]);
	return { DateRange: compMod.default, vueRuntime };
}

function mountDateRange(DateRange, vueRuntime) {
	let pickerProps = null;
	let exposed = null;
	let loadedCount = 0;

	const ElDatePickerStub = vueRuntime.defineComponent({
		name: 'ElDatePicker',
		inheritAttrs: false,
		setup(_props, { attrs }) {
			pickerProps = attrs;
			return () => vueRuntime.h('div');
		}
	});

	const Host = vueRuntime.defineComponent({
		setup() {
			const compRef = vueRuntime.ref(null);
			vueRuntime.onMounted(() => {
				exposed = compRef.value;
			});
			return () => vueRuntime.h(DateRange, {
				ref: compRef,
				schemaKey: 'create_time',
				schema: {
					label: '创建时间',
					option: { valueFormat: 'YYYY-MM-DD', clearable: true }
				},
				onLoaded: () => { loadedCount += 1; }
			});
		}
	});

	const noop = () => {};
	const createNode = (type, tag) => ({ type, tag, children: [], props: {}, parentNode: null });
	const renderer = vueRuntime.createRenderer({
		patchProp(el, key, _prev, next) { el.props[key] = next; },
		insert(child, parent) { child.parentNode = parent; parent.children.push(child); },
		remove(child) {
			if (!child.parentNode) return;
			const idx = child.parentNode.children.indexOf(child);
			if (idx >= 0) child.parentNode.children.splice(idx, 1);
			child.parentNode = null;
		},
		createElement(tag) { return createNode('element', tag); },
		createText(text) { return { type: 'text', text, parentNode: null }; },
		createComment(text) { return { type: 'comment', text, parentNode: null }; },
		setText: noop,
		setElementText: noop,
		parentNode(node) { return node.parentNode; },
		nextSibling(node) {
			if (!node.parentNode) return null;
			const list = node.parentNode.children;
			const idx = list.indexOf(node);
			return idx >= 0 && idx + 1 < list.length ? list[idx + 1] : null;
		}
	});

	const app = renderer.createApp(Host);
	app.component('el-date-picker', ElDatePickerStub);
	app.mount({ type: 'root', children: [], props: {}, parentNode: null });

	return {
		getPickerProps: () => pickerProps,
		getLoadedCount: () => loadedCount,
		getValue: () => exposed.getValue(),
		reset: () => exposed.reset(),
		setRange: value => pickerProps['onUpdate:modelValue'](value),
		unmount: () => app.unmount()
	};
}

describe('date-range 组件与 Day.js 日期格式化', function() {
	it('显式声明 dayjs 且不再依赖 moment', () => {
		const pkg = JSON.parse(fs.readFileSync(path.join(xenoRoot, 'package.json'), 'utf8'));
		assert.equal(typeof pkg.dependencies.dayjs, 'string');
		assert.ok(pkg.dependencies.dayjs.length > 0);
		assert.equal(pkg.dependencies.moment, undefined);

		const vueSource = fs.readFileSync(dateRangeVuePath, 'utf8');
		assert.equal(vueSource.includes('moment'), false);
	});

	it('真实组件保留 loaded、schema.option、reset 与 getValue 行为', async () => {
		const { DateRange, vueRuntime } = await loadCompiledDateRange();
		const mounted = mountDateRange(DateRange, vueRuntime);
		try {
			assert.equal(mounted.getLoadedCount(), 1);
			assert.deepEqual(mounted.getValue(), {});

			const attrs = mounted.getPickerProps();
			assert.equal(attrs.type, 'daterange');
			assert.equal(attrs['range-separator'], '至');
			assert.equal(attrs['start-placeholder'], '创建时间(开始)');
			assert.equal(attrs['end-placeholder'], '创建时间(结束)');
			assert.equal(attrs.valueFormat, 'YYYY-MM-DD');
			assert.equal(attrs.clearable, true);

			// 空范围与不完整输入返回 {}
			for (const empty of [ [], [ new Date(2024, 1, 29) ], null, undefined ]) {
				mounted.setRange(empty);
				assert.deepEqual(mounted.getValue(), {});
			}

			// 单日、跨月、跨年、闰日、时间戳与常用日期字符串
			mounted.setRange([ new Date(2024, 5, 15, 0, 0, 0), new Date(2024, 5, 15, 23, 59, 59) ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: '2024-06-15', create_time_end: '2024-06-15' });

			mounted.setRange([ new Date(2024, 11, 31, 23, 59, 59), new Date(2025, 0, 1, 0, 0, 0) ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: '2024-12-31', create_time_end: '2025-01-01' });

			mounted.setRange([ '2024-02-29', '2024-03-01' ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: '2024-02-29', create_time_end: '2024-03-01' });

			mounted.setRange([ '2024/02/29 00:00:00', '20240301' ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: '2024-02-29', create_time_end: '2024-03-01' });

			mounted.setRange([ new Date(2024, 1, 29, 0, 0, 0).getTime(), new Date(2024, 11, 31, 23, 59, 59).getTime() ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: '2024-02-29', create_time_end: '2024-12-31' });

			// 非法日历日、空串、null、无效 Date 及长整数串不溢出，返回 Invalid date
			mounted.setRange([ '2023-02-29', '2024-02-30' ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: 'Invalid date', create_time_end: 'Invalid date' });

			mounted.setRange([ '2024-13-01', '' ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: 'Invalid date', create_time_end: 'Invalid date' });

			mounted.setRange([ null, new Date(NaN) ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: 'Invalid date', create_time_end: 'Invalid date' });

			mounted.setRange([ '1709164800000', 'not-a-date' ]);
			assert.deepEqual(mounted.getValue(), { create_time_start: 'Invalid date', create_time_end: 'Invalid date' });

			// reset 清空选中范围
			mounted.reset();
			assert.deepEqual(mounted.getValue(), {});
		} finally {
			mounted.unmount();
		}
	});

	it('在 UTC、Asia/Shanghai、America/Los_Angeles 时区下本地午夜、闰日、夏令时与非法日期边界一致', () => {
		const formatDateUrl = pathToFileURL(formatDatePath).href;
		const script = `
			import assert from 'node:assert/strict';
			import { formatDate } from ${JSON.stringify(formatDateUrl)};
			assert.equal(formatDate(new Date(2024, 1, 29, 0, 0, 0, 0)), '2024-02-29');
			assert.equal(formatDate(new Date(2024, 11, 31, 23, 59, 59, 999)), '2024-12-31');
			assert.equal(formatDate(new Date(2025, 0, 1, 0, 0, 0, 0)), '2025-01-01');
			assert.equal(formatDate(new Date(2024, 2, 10, 0, 0, 0, 0)), '2024-03-10');
			assert.equal(formatDate(new Date(2024, 10, 3, 0, 0, 0, 0)), '2024-11-03');
			assert.equal(formatDate('2024-02-29'), '2024-02-29');
			assert.equal(formatDate('2024-03-10'), '2024-03-10');
			assert.equal(formatDate('2024-11-03'), '2024-11-03');
			assert.equal(formatDate('2024-02-29 00:00:00'), '2024-02-29');
			assert.equal(formatDate(new Date(2024, 1, 29, 0, 0, 0).getTime()), '2024-02-29');
			assert.equal(formatDate('2023-02-29'), 'Invalid date');
			assert.equal(formatDate('2024-02-30'), 'Invalid date');
			assert.equal(formatDate('2024-13-01'), 'Invalid date');
			assert.equal(formatDate('20230229'), 'Invalid date');
			assert.equal(formatDate('2024-02-30T12:00:00Z'), 'Invalid date');
			assert.equal(formatDate(''), 'Invalid date');
			assert.equal(formatDate('   '), 'Invalid date');
			assert.equal(formatDate(null), 'Invalid date');
			assert.equal(formatDate(new Date(NaN)), 'Invalid date');
			assert.equal(formatDate('1709164800000'), 'Invalid date');
			assert.equal(formatDate('1709164800'), 'Invalid date');
		`;

		for (const tz of [ 'UTC', 'Asia/Shanghai', 'America/Los_Angeles' ]) {
			execFileSync(process.execPath, [ '--input-type=module', '-e', script ], {
				env: { ...process.env, TZ: tz },
				stdio: 'pipe'
			});
		}
	});
});
