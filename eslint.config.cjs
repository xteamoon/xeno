// ESLint 9 flat config：由 .eslintrc / .eslintignore 迁移，规则逐条保留
const vue = require('eslint-plugin-vue');
const tseslint = require('typescript-eslint');
const globals = require('globals');

// 原 .eslintrc 中关闭的规则（jsdoc/* 对应插件未安装，迁移时删除）
const offRules = [
	'strict',
	'valid-jsdoc',
	'linebreak-style',
	'array-bracket-spacing',
	'prefer-promise-reject-errors',
	'comma-dangle',
	'newline-per-chained-call',
	'no-loop-func',
	'no-empty',
	'no-else-return',
	'no-unneeded-ternary',
	'no-eval',
	'prefer-destructuring',
	'no-param-reassign',
	'max-len',
	'no-restricted-syntax',
	'no-plusplus',
	'no-useless-escape',
	'no-nested-ternary',
	'radix',
	'arrow-body-style',
	'arrow-parens',
	'vue/multi-word-component-names',
	'vue/valid-v-for',
	'vue/no-multiple-template-root'
].reduce((rules, name) => ({ ...rules, [name]: 'off' }), {});

// caughtErrors: 'none' 保持 ESLint 7 的默认行为（ESLint 9 默认改为 all）
const unusedVars = [ 'error', { args: 'none', caughtErrors: 'none' } ];

module.exports = [
	{
		ignores: [ '**/node_modules/**', '**/public/**', 'docs/**', 'dist/**' ]
	},
	...vue.configs['flat/recommended'],
	{
		files: [ '**/*.{js,vue}' ],
		languageOptions: {
			ecmaVersion: 'latest',
			sourceType: 'module',
			globals: {
				...globals.browser,
				...globals.node,
				$: 'readonly',
				axios: 'readonly',
				Vue: 'readonly'
			}
		},
		rules: {
			'no-unused-vars': unusedVars,
			...offRules
		}
	},
	...tseslint.configs.recommended.map(config => ({ ...config, files: [ '**/*.ts' ] })),
	{
		files: [ '**/*.ts' ],
		rules: {
			'@typescript-eslint/no-unused-vars': unusedVars
		}
	}
];
