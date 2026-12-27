import fs from 'node:fs';
import path from 'node:path';

/**
 * xeno 包根目录
 * 源码运行时是仓库根，npm 安装后运行 dist/ 时也能回到包根。
 * 非代码资源（app/pages、app/view、app/public）一律基于它定位，见 sdd/part2-ts/plan.md「路径规则」。
 */
function findPkgRoot(start: string): string {
	let dir = start;
	for (;;) {
		const file = path.join(dir, 'package.json');
		if (fs.existsSync(file)) {
			const pkg = JSON.parse(fs.readFileSync(file, 'utf8')) as { name?: string };
			if (pkg.name === '@xteamoon/xeno') {
				return dir;
			}
		}
		const parent = path.dirname(dir);
		if (parent === dir) {
			throw new Error(`[xeno] package root not found from ${start}`);
		}
		dir = parent;
	}
}

export const PKG_ROOT = findPkgRoot(import.meta.dirname);
