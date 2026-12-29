// 分片边界可以落在字段名、引号、空白或值的任意位置。
const headers = ['authorization', 'cookie', 'set-cookie'];
const fields = [
	'api-key', 'api_key', 'apikey', 'password', 'passwd', 'secret', 's_sign', 'jwtsecrekey',
	'token', 'access-token', 'access_token', 'accesstoken', 'refresh-token', 'refresh_token', 'refreshtoken'
];
const names = [...headers, ...fields];
export const secretKey = new RegExp('^(?:' + names.join('|') + ')$', 'i');
const start = new RegExp(String.raw`\b(?:(${headers.join('|')})["']?\s*[:=]|(${fields.join('|')})["']?\s*[:=]|(bearer)\s|sk-[\w-]{6})`, 'ig');
const prefixes = new Set<string>();
for (const key of [...names, 'bearer', 'sk-']) {
	for (let i = 1; i <= key.length; i++) prefixes.add(key.slice(0, i));
}
const tail = new RegExp(String.raw`\b(?:(?:${names.join('|')})["']?\s*|sk-[\w-]{0,5}|${[...prefixes].join('|')})$`, 'i');
const mask = '[redacted]';
const boundary = { line: /[\r\n]/g, token: /[\s,;}]/g, bearer: /[\s,;]/g, key: /[^\w-]/g };
const STAGE_LIMIT = 16;

/** 一次模型回复一个实例。只延迟可能构成字段名的尾部，敏感值直接跳过，不保存或反复扫描。 */
export class TextRedactor {
	private prefix = '';
	private spaces = '';
	private word = false;
	private waiting?: 'line' | 'token' | 'bearer';
	private hidden?: keyof typeof boundary;
	private quote = '';
	private escaped = false;

	get pending(): boolean {
		return Boolean(this.prefix || this.spaces);
	}

	write(delta: string): string {
		if (!delta) return '';
		// 超长分隔空白分多次到达时只追加，直到看到下一个非空字符再检查一次。
		if (this.spaces && !/\S/.test(delta)) {
			this.spaces += delta;
			return '';
		}
		// 保留左侧的单词边界，避免把 my + token=... 当成独立的 token。
		const text = (this.word ? '_' : '') + this.prefix + this.spaces + delta;
		let i = this.word ? 1 : 0;
		this.prefix = this.spaces = '';
		let output = '';
		while (i < text.length) {
			if (this.waiting) {
				if (/\s/.test(text[i])) {
					if (this.waiting === 'token') output += text[i];
					i++;
					continue;
				}
				// token=Bearer xxx 中的第一个空格不代表凭据结束。
				if (this.waiting === 'token' && /b/i.test(text[i])) {
					const scheme = text.slice(i, i + 7).toLowerCase();
					if ('bearer'.startsWith(scheme)) { this.prefix = scheme; break; }
					if (/^bearer\s/.test(scheme)) {
						this.waiting = 'bearer';
						i += scheme.length;
						continue;
					}
				}
				output += mask;
				if (this.waiting === 'token' && /["']/.test(text[i])) this.quote = text[i++];
				else this.hidden = this.waiting;
				this.waiting = undefined;
			}
			if (this.quote) {
				while (i < text.length) {
					const char = text[i++];
					if (this.escaped) this.escaped = false;
					else if (char === '\\') this.escaped = true;
					else if (char === this.quote) { this.quote = ''; break; }
				}
				continue;
			}
			if (this.hidden) {
				const stop = boundary[this.hidden];
				stop.lastIndex = i;
				const end = stop.exec(text);
				if (!end) { i = text.length; break; }
				i = end.index;
				this.hidden = undefined;
			}
			start.lastIndex = i;
			const match = start.exec(text);
			if (!match) {
				const incomplete = tail.exec(text);
				const end = incomplete && incomplete.index >= i ? incomplete.index : text.length;
				output += text.slice(i, end);
				this.prefix = text.slice(end).trimEnd();
				this.spaces = text.slice(end + this.prefix.length);
				i = end;
				break;
			}
			output += text.slice(i, match.index);
			i = start.lastIndex;
			if (match[1]) this.waiting = 'line';
			else if (match[2]) { output += match[0]; this.waiting = 'token'; }
			else if (match[3]) this.waiting = 'bearer';
			else { output += mask; this.hidden = 'key'; }
		}
		this.word = i > 0 && /\w/.test(text[i - 1]);
		return output;
	}

	finish(): string {
		const remaining = this.waiting && this.prefix ? mask : this.prefix + this.spaces;
		this.prefix = this.spaces = this.quote = '';
		this.waiting = this.hidden = undefined;
		this.escaped = this.word = false;
		return remaining;
	}
}

/** 公开流交付边界：复用单一 TextRedactor，仅在仍有歧义尾部且暂存正文极短时合并，避免把短块拆成多条 delta。 */
export function createDeltaRedactor() {
	const redactor = new TextRedactor();
	let staged = '';
	return {
		write(delta: string): string {
			const part = redactor.write(delta);
			if (redactor.pending && staged.length + part.length <= STAGE_LIMIT) {
				staged += part;
				return '';
			}
			const out = staged + part;
			staged = '';
			return out;
		},
		finish(): string {
			const out = staged + redactor.finish();
			staged = '';
			return out;
		}
	};
}

export function cleanText(value: string): string {
	start.lastIndex = 0;
	if (!start.test(value)) return value;
	const redactor = new TextRedactor();
	return redactor.write(value) + redactor.finish();
}
