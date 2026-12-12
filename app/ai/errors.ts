/** 只传入框架定义的公开错误信息，禁止转发供应商或文件系统异常。 */
export class AiError extends Error {
	readonly code: number;
	constructor(message: string, code = 50000) {
		super(message);
		this.code = code;
	}
}
