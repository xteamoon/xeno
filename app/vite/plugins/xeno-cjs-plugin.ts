// 兼容 webpack 时代的业务扩展文件：pages 里的 `module.exports = X` → `export default X`
// webpack 能混用 CommonJS / ESM，Vite（dev 原生 ESM / build rollup）不能；
// 业务 pages 不改（plan），由框架统一转换，所有业务项目一起受益。
import path from 'node:path';
import type { Plugin } from 'vite';
import { PKG_ROOT } from '../../../xeno-core/utils/pkg-root.ts';

// 只处理框架 + 业务两棵 pages 树，不碰 node_modules（框架 pages 是非代码资源，经包根定位）
const PAGE_DIRS = [
	path.resolve(PKG_ROOT, './app/pages'),
	path.resolve(process.cwd(), './app/pages')
].map(dir => dir + path.sep);

// 只用到的 ESTree 节点字段（rollup this.parse 的返回结构）
interface AstNode {
	type: string;
	start: number;
	expression?: {
		type: string;
		operator?: string;
		start: number;
		left?: { type: string; object?: { type: string; name?: string }; property?: { type: string; name?: string } };
		right?: { start: number };
	};
}

function isPageFile(id: string): boolean {
	const file = id.split('?')[0];
	return file.endsWith('.js') && PAGE_DIRS.some(dir => file.startsWith(dir));
}

// 是否为顶层 `module.exports = ...`
function isModuleExportsAssign(node: AstNode): boolean {
	const expr = node.type === 'ExpressionStatement' ? node.expression : undefined;
	return !!expr &&
		expr.type === 'AssignmentExpression' &&
		expr.operator === '=' &&
		expr.left?.type === 'MemberExpression' &&
		expr.left.object?.type === 'Identifier' && expr.left.object.name === 'module' &&
		expr.left.property?.type === 'Identifier' && expr.left.property.name === 'exports';
}

export default (): Plugin => ({
	name: 'xeno-cjs-plugin',
	// 在 vite 的 import 分析之前转换
	enforce: 'pre',
	transform(code, id) {
		if (!isPageFile(id) || !code.includes('module.exports')) {
			return null;
		}
		const body = this.parse(code).body as unknown as AstNode[];
		// 已经是 ESM 的文件不处理
		if (body.some(n => /^(Import|Export)/.test(n.type))) {
			return null;
		}
		const targets = body.filter(isModuleExportsAssign);
		if (targets.length !== 1) {
			return null;
		}
		// 只替换 `module.exports =` 这一段，右侧表达式原样保留
		const expr = targets[0].expression!;
		return {
			code: code.slice(0, expr.start) + 'export default ' + code.slice(expr.right!.start),
			map: null
		};
	}
});
