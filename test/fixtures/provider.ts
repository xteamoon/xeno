export default class TestProvider {
	calls = 0;

	async chat() {
		this.calls++;
		return { message: { role: 'assistant', content: '你好' } };
	}

	async *stream(messages: Array<{ content: string }>) {
		this.calls++;
		yield { delta: '你' };
		if (messages[0].content === 'fail') throw new Error('fake-upstream-secret');
		yield { delta: '好' };
	}
}
