import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AiError } from '../../errors.ts';

export function isId(value: unknown): value is string {
	return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

export function assertId(value: string): void {
	if (!isId(value)) throw new AiError('标识格式不合法', 442);
}

export function partition(...keys: string[]): string {
	if (keys.some(key => !key?.trim())) throw new AiError('缺少存储分区');
	return createHash('sha256').update(JSON.stringify(keys)).digest('hex');
}

export async function readJson<T>(file: string, flag?: number, signal?: AbortSignal): Promise<T | undefined> {
	try {
		return JSON.parse(await readFile(file, { encoding: 'utf8', flag, signal })) as T;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
		throw error;
	}
}

export async function replaceJson(file: string, data: unknown): Promise<void> {
	await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
	const temp = file + '.' + randomUUID() + '.tmp';
	try {
		await writeFile(temp, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
		await rename(temp, file);
	} catch (error) {
		await unlink(temp).catch(() => {});
		throw error;
	}
}
