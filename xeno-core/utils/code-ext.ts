import path from 'node:path';

/**
 * 当前运行的代码扩展名：源码直跑为 .ts，npm 安装后跑 dist/ 为 .js
 *
 * tsc 的 rewriteRelativeImportExtensions 只改写静态 import，不改写动态 import('./x.ts')，
 * 所以相对路径的动态 import 必须用它拼扩展名：
 *   await import(`./x${CODE_EXT}`) as typeof import('./x.ts')
 */
export const CODE_EXT = path.extname(import.meta.filename);
