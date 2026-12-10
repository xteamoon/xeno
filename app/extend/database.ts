import knex from 'knex';
import type Knex from 'knex';
import type { XenoApp } from '../../types/app.ts';

/**
 * 数据库：app.config.db 存在时创建 knex 实例，挂载为 app.database
 */
export default (app: XenoApp): Knex | undefined => {
	const { db: dbConfig } = app.config;
	if (!dbConfig) { return; }
	return knex(dbConfig as Knex.Config);
};
