const assert = require('node:assert/strict');
const createDatabase = require('../../app/extend/database.ts').default;

describe('数据库扩展（Knex + mysql2 离线编译）', () => {
	it('未配置 app.config.db 时返回 undefined', () => {
		const db = createDatabase({ config: {} });
		assert.equal(db, undefined);
	});

	it('配置 mysql2 时可离线编译 SQL 并正常 destroy', async () => {
		const db = createDatabase({
			config: {
				db: {
					client: 'mysql2',
					connection: {
						host: '127.0.0.1',
						port: 3306,
						user: 'offline_user',
						password: 'offline_password',
						database: 'offline_db'
					},
					pool: { min: 0, max: 1 }
				}
			}
		});
		assert.ok(db);
		try {
			const selectQuery = db('t_user').select('*').where({ user_id: 'u1', status: 1 }).toSQL();
			assert.match(selectQuery.sql, /select \* from `t_user` where `user_id` = \? and `status` = \?/i);
			assert.deepEqual(selectQuery.bindings, ['u1', 1]);

			const countQuery = db('t_user').countDistinct('user_id as user_amount').where({ status: 1 }).toSQL();
			assert.match(countQuery.sql, /count\(distinct `user_id`\) as `user_amount`/i);
			assert.deepEqual(countQuery.bindings, [1]);

			const insertQuery = db('t_user').insert({ user_id: 'u2', username: 'alice' }).toSQL();
			assert.match(insertQuery.sql, /insert into `t_user`/i);
			assert.deepEqual(insertQuery.bindings, ['u2', 'alice']);

			const updateQuery = db('t_user').update({ nickname: 'bob' }).where({ user_id: 'u2' }).toSQL();
			assert.match(updateQuery.sql, /update `t_user` set `nickname` = \? where `user_id` = \?/i);
			assert.deepEqual(updateQuery.bindings, ['bob', 'u2']);
		} finally {
			await db.destroy();
		}
	});
});
