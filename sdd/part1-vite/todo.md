

### Vite-5
1. 我选了 vite 7，没用最新的 vite 8。 vite 8 换成了 Rolldown，配置项改叫 rolldownOptions；plan 和施工单写的都是 rollupOptions，用 vite 7 正好对得上。
2. less 升级超出了施工单范围。 vite 7 要求 less 4，用 less 3 时 npm 安装直接报依赖冲突。webpack 的 less-loader 11 两个版本都支持。less 4 的主要变化是除法必须写在括号里，我查过，现有样式里没有用到除法。xeno 和 elpis-demo 的 31 个 less 样式块用 less 4 编译，全部通过，所以 webpack 构建不会受影响。