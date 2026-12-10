// 测试 fixture：仅在 xeno 仓库内跑 npm test 时被加载（cwd = xeno），不随包发布
module.exports = {
	mode: 'dashboard',
	name: '测试商城',
	desc: 'xeno 单测用 model',
	menu: [{
		key: 'product',
		name: '商品管理',
		menuType: 'module',
		moduleType: 'schema',
		schemaConfig: {
			api: '/api/proj/product',
			schema: {
				type: 'object',
				properties: {
					product_id: { type: 'string', label: '商品ID' },
					product_name: { type: 'string', label: '商品名称' }
				}
			}
		}
	}, {
		key: 'setting',
		name: '设置',
		menuType: 'group',
		subMenu: [{
			key: 'about',
			name: '关于',
			menuType: 'module',
			moduleType: 'iframe',
			iframeConfig: { path: 'https://example.com' }
		}, {
			key: 'todo',
			name: '待办',
			menuType: 'module',
			moduleType: 'custom',
			customConfig: { path: '/todo' }
		}]
	}, {
		key: 'data',
		name: '数据',
		menuType: 'module',
		moduleType: 'sider',
		siderConfig: {
			menu: [{
				key: 'report',
				name: '报表',
				menuType: 'module',
				moduleType: 'iframe',
				iframeConfig: { path: 'https://example.com/report' }
			}]
		}
	}]
};
