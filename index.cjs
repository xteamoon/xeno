// xeno 入口桥（唯一的 dist / 源码判断点，见 sdd/part2-ts/plan.md「发布」）
// - npm 安装（路径含 node_modules）：Node 不剥离 node_modules 里的 .ts → 加载 prepack 编译的 dist/
// - 源码 / file: / npm link：直接运行 .ts（Node 原生类型剥离）
// 保持 CJS：业务项目 const { serverStart } = require('xeno') 写法不变
const path = require('path');

const inNodeModules = __dirname.split(path.sep).includes('node_modules');

module.exports = require(inNodeModules ? './dist/xeno.js' : './xeno.ts').default;
