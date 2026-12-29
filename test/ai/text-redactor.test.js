const assert = require('node:assert/strict');
const { TextRedactor, cleanText } = require('../../app/ai/text-redactor.ts');

function stream(parts) {
	const redactor = new TextRedactor();
	return parts.map(part => redactor.write(part)).join('') + redactor.finish();
}

describe('公开文本脱敏', () => {
	it('字段、引号、转义、请求头和密钥按任意位置切分都和完整正文一致', () => {
		for (const [raw, safe] of [
			['甲 token=fixture-value, 乙', '甲 token=[redacted], 乙'],
			['token=Bearer fixture-value; 好', 'token=[redacted]; 好'],
			['{"access_token" : "first \\"fixture-value\\" end","ok":1}', '{"access_token" : [redacted],"ok":1}'],
			["refresh-token= 'fixture-value 和空格'\n", 'refresh-token= [redacted]\n'],
			['secret=b', 'secret=[redacted]'],
			['password="未闭合 fixture-value', 'password=[redacted]'],
			['Api_Key = fixture-value; PASSWD: 123}', 'Api_Key = [redacted]; PASSWD: [redacted]}'],
			['授权 Authorization: Bearer fixture-value\r\n结束', '授权 [redacted]\r\n结束'],
			['Set-Cookie: a=fixture-value; path=/\nCookie: b=fixture-value\n', '[redacted]\n[redacted]\n'],
			['Bearer fixture-value, sk-abcdef_more-1234。', '[redacted], [redacted]。'],
			['普通内容 mytoken=a, sk-hi, token 列表', '普通内容 mytoken=a, sk-hi, token 列表'],
			['一个 token', '一个 token'], ['hello 😃!', 'hello 😃!']
		]) {
			assert.equal(cleanText(raw), safe);
			assert.equal(stream([...raw]), safe);
			for (let i = 0; i <= raw.length; i++) {
				assert.equal(stream([raw.slice(0, i), '', raw.slice(i)]), safe, raw + ' @' + i);
			}
		}
	});

	it('普通文字及时返回，流间状态隔离，超长值不会被逐片保留', () => {
		const a = new TextRedactor(), b = new TextRedactor();
		assert.equal(a.write('先输出这段。to'), '先输出这段。');
		assert.equal(b.write('first'), 'first');
		a.write('ken');
		for (let i = 0; i < 1000; i++) a.write(' ');
		assert.equal(a.write('=fixture-value'), 'token' + ' '.repeat(1000) + '=[redacted]');
		for (let i = 0; i < 1000; i++) assert.equal(a.write('x'.repeat(256)), '');
		assert.equal(b.write(' value'), ' value');
		assert.equal(a.write('; 后面的文字'), '; 后面的文字');
		assert.equal(a.finish(), '');
		assert.equal(a.write('新一轮'), '新一轮');
	});
});
