import log4js from 'log4js';
import type { XenoApp, XenoLogger } from '../../types/app.ts';

/**
 * 日志工具
 * 外部调用 app.logger.info app.logger.error
 */
export default (app: XenoApp): XenoLogger => {
	let logger: XenoLogger;

	if (app.env.isLocal()) {
		// 打印在控制台即可
		logger = console;
	} else {
		// 把日志输出并落地到磁盘（日志落盘）
		log4js.configure({
			appenders: {
				console: {
					type: 'console'
				},
				// 日志文件切分
				dateFile: {
					type: 'dateFile',
					filename: './logs/application.log',
					pattern: '.yyyy-MM-dd'
				}
			},
			categories: {
				default: {
					appenders: [ 'console', 'dateFile' ],
					level: 'trace'
				}
			}
		});
		logger = log4js.getLogger();
	}

	return logger;
};
