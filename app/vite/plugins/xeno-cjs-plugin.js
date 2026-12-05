// 兼容 webpack 时代的业务扩展文件：pages 里的 `module.exports = X` → `export default X`
// webpack 能混用 CommonJS / ESM，Vite（dev 原生 ESM / build rollup）不能；
// 业务 pages 不改（plan），由框架统一转换，所有业务项目一起受益。
const path = require('path');

// 只处理框架 + 业务两棵 pages 树，不碰 node_modules
const PAGE_DIRS = [
	path.resolve(__dirname, '../../pages'),
	path.resolve(process.cwd(), './app/pages')
].map(dir => dir + path.sep);

function isPageFile(id) {
	const file = id.split('?')[0];
	return file.endsWith('.js') && PAGE_DIRS.some(dir => file.startsWith(dir));
}

// 是否为顶层 `module.exports = ...`
function isModuleExportsAssign(node) {
	const expr = node.type === 'ExpressionStatement' && node.expression;
	return !!expr &&
		expr.type === 'AssignmentExpression' &&
		expr.operator === '=' &&
		expr.left.type === 'MemberExpression' &&
		expr.left.object.type === 'Identifier' && expr.left.object.name === 'module' &&
		expr.left.property.type === 'Identifier' && expr.left.property.name === 'exports';
}

module.exports = () => ({
	name: 'xeno-cjs-plugin',
	// 在 vite 的 import 分析之前转换
	enforce: 'pre',
	transform(code, id) {
		if (!isPageFile(id) || !code.includes('module.exports')) {
			return null;
		}
		const ast = this.parse(code);
		// 已经是 ESM 的文件不处理
		if (ast.body.some(n => /^(Import|Export)/.test(n.type))) {
			return null;
		}
		const targets = ast.body.filter(isModuleExportsAssign);
		if (targets.length !== 1) {
			return null;
		}
		// 只替换 `module.exports =` 这一段，右侧表达式原样保留
		const expr = targets[0].expression;
		return {
			code: code.slice(0, expr.start) + 'export default ' + code.slice(expr.right.start),
			map: null
		};
	}
});
