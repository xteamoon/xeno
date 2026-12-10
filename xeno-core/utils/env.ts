import type { XenoEnv } from '../../types/app.ts';

// 环境配置：通过 _ENV 区分 本地 / 测试 / 生产
export default function env(): XenoEnv {
	return {
		// 判断是否本地环境
		isLocal(): boolean {
			return process.env._ENV === 'local';
		},

		// 判断是否测试环境
		isBeta(): boolean {
			return process.env._ENV === 'beta';
		},

		// 判断是否生产环境
		isProduction(): boolean {
			return process.env._ENV === 'production';
		},

		// 获取当前环境
		get(): string {
			return process.env._ENV ?? 'local';
		}
	};
}
