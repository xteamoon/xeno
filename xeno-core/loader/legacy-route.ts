import type { Layer, LayerOptions, Router, RouterContext, RouterMiddleware } from '@koa/router';
import { compile, pathToRegexp } from 'path-to-regexp';
import type { Key } from 'path-to-regexp';

type LayerKey = Layer['paramNames'][number];

interface AdaptedRoute {
	path: string | RegExp;
	adaptParams?: RouterMiddleware;
	configureLayer?: (layer: Layer, routerParams: Router['params']) => void;
}

function safeDecodeOnce(value: string): string {
	if (!value.includes('%')) return value;
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

function setParam(ctx: RouterContext, key: string, value: string): void {
	const params = { ...ctx.params, [key]: value };
	ctx.params = params;
	ctx.request.params = params;
}

function joinPrefix(prefix: string | undefined, pattern: string, strict = false): string {
	const clean = (prefix ?? '').replace(/\/+$/, '');
	if (!clean) return pattern;
	return pattern === '/' && !strict ? clean : `${clean}${pattern}`;
}

function toRegexpOpts(opts: LayerOptions) {
	return {
		delimiter: '/',
		sensitive: opts.sensitive ?? false,
		strict: opts.strict ?? false,
		end: opts.end ?? true
	};
}

function toLayerKeys(keys: Key[]): LayerKey[] {
	return keys.map(k => ({ type: 'param', name: String(k.name) }));
}

function isLegacyRoutePath(routePath: string): boolean {
	return (
		routePath === '*' ||
		routePath.endsWith('/*') ||
		/[?+(]/.test(routePath) ||
		/(^|\/)\*(?=$|\/)/.test(routePath) ||
		/:[A-Za-z_$][A-Za-z0-9_$]*\*/.test(routePath)
	);
}

export function isLegacyRouteError(err: unknown, routePath: string): boolean {
	return err instanceof TypeError && 'originalPath' in err && isLegacyRoutePath(routePath);
}

function buildLegacyUrl(pattern: string, paramNames: LayerKey[], args: unknown[]): string {
	const toPath = compile(pattern, { encode: encodeURIComponent });
	const [first, second] = args;
	let params: Record<string, string | string[]> = {};
	let query: unknown;

	if (first && typeof first === 'object' && !Array.isArray(first)) {
		params = Object.fromEntries(
			Object.entries(first as Record<string, unknown>)
				.filter(([, v]) => v !== undefined)
				.map(([k, v]) => [k, Array.isArray(v) ? v.map(String) : String(v)])
		);
		if (second && typeof second === 'object' && 'query' in second) {
			query = (second as { query?: unknown }).query;
		}
	} else if (args.length > 0) {
		paramNames.forEach((key, idx) => {
			if (args[idx] !== undefined) {
				params[key.name] = String(args[idx]);
			}
		});
	}

	const url = toPath(params);
	if (!query) return url;
	const qs = typeof query === 'string'
		? query.replace(/^\?/, '')
		: new URLSearchParams(query as Record<string, string>).toString();
	return qs ? `${url}?${qs}` : url;
}

// 无状态 Layer 适配方法：所有状态存于各实例自身的 this.path / this.paramNames / this.opts，
// 确保 @koa/router@16 cloneLayer 多次挂载与 prefix 替换完全隔离。
// 注：@koa/router@16 类型中 Layer.setPrefix / url / params / param 标为 @private，
// 此耦合严格限定在本模块且仅作用于旧语法编译层，由 router-compat 回归测试保护。
function legacySetPrefix(this: Layer, prefixPath: string): Layer {
	if (typeof this.path !== 'string') return this;
	this.path = joinPrefix(prefixPath, this.path, this.opts.strict);
	const keys: Key[] = [];
	this.regexp = pathToRegexp(this.path, keys, toRegexpOpts(this.opts));
	this.paramNames = toLayerKeys(keys);
	return this;
}

function legacyUrl(this: Layer, ...args: unknown[]): string {
	if (typeof this.path !== 'string') {
		throw new TypeError('Cannot generate URL for non-string route path');
	}
	return buildLegacyUrl(this.path, this.paramNames, args);
}

function normalizeLegacyWildcards(pattern: string): string {
	let out = '';
	let parenDepth = 0;
	let inCharClass = false;
	for (let i = 0; i < pattern.length; i++) {
		const ch = pattern[i];
		if (ch === '\\' && i + 1 < pattern.length) {
			out += ch + pattern[++i];
			continue;
		}
		if (parenDepth > 0) {
			if (inCharClass) {
				if (ch === ']') inCharClass = false;
			} else if (ch === '[') {
				inCharClass = true;
			} else if (ch === '(') {
				parenDepth++;
			} else if (ch === ')') {
				parenDepth--;
			}
			out += ch;
			continue;
		}
		if (ch === '(') {
			parenDepth = 1;
			out += ch;
			continue;
		}
		if (
			ch === '*' &&
			(i === 0 || pattern[i - 1] === '/') &&
			(i + 1 === pattern.length || pattern[i + 1] === '/')
		) {
			out += '(.*)';
			continue;
		}
		out += ch;
	}
	return out;
}

/**
 * 仅在 @koa/router@16 (path-to-regexp@8) 拒绝旧语法路径时调用：
 * - `*` 与无其他旧修饰符的尾 `/*` 映射为原生 `/{*"0"}`，无内部键名冲突，保留 prefix/param/单次解码。
 * - 其余旧语法交由 path-to-regexp@6.3.0 编译，并将原始 pattern 保存在各 layer.path 上，通过无状态方法兼容 clone、prefix、param 与命名 URL。
 */
export function adaptLegacyRoute(routePath: string, opts: LayerOptions = {}): AdaptedRoute {
	if (routePath === '*') {
		const adaptParams: RouterMiddleware = (ctx, next) => {
			setParam(ctx, '0', safeDecodeOnce(ctx.path));
			return next();
		};
		return { path: '/{*"0"}', adaptParams };
	}

	if (routePath.endsWith('/*') && !/[?+*(]/.test(routePath.slice(0, -2))) {
		const adaptParams: RouterMiddleware = (ctx, next) => {
			if (ctx.params['0'] === undefined) {
				setParam(ctx, '0', '');
			}
			return next();
		};
		return { path: `${routePath.slice(0, -2)}/{*"0"}`, adaptParams };
	}

	const basePattern = normalizeLegacyWildcards(routePath);
	const initialPath = joinPrefix(opts.prefix, basePattern, opts.strict);
	const initialKeys: Key[] = [];
	const initialRegexp = pathToRegexp(initialPath, initialKeys, toRegexpOpts(opts));

	const configureLayer = (layer: Layer, routerParams: Router['params']): void => {
		layer.path = initialPath;
		layer.paramNames = toLayerKeys(initialKeys);
		layer.setPrefix = legacySetPrefix;
		layer.url = legacyUrl;

		const origParams = layer.params;
		layer.params = function legacyParams(this: Layer, path, captures, existing, isDecoded) {
			const result = origParams.call(this, path, captures, existing, isDecoded);
			captures.forEach((value, idx) => {
				const key = this.paramNames[idx];
				if (key && value === '') {
					result[key.name] = '';
				}
			});
			return result;
		};

		for (const [paramName, registered] of Object.entries(routerParams)) {
			const handlers = Array.isArray(registered) ? registered : [registered];
			for (const handler of handlers) {
				layer.param(paramName, handler);
			}
		}
	};

	return { path: initialRegexp, configureLayer };
}
