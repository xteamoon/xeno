import path from 'node:path';
import { constants } from 'node:fs';
import { unlink } from 'node:fs/promises';
import type { MemoryScope } from '../../../types/ai.d.ts';
import type { Pause } from '../interaction/continuation.ts';
import { assertId, partition, readJson, replaceJson } from './internal/files.ts';

export interface InteractionStore {
	load(scope: MemoryScope, threadId: string, signal?: AbortSignal): Promise<Pause | undefined>;
	save(scope: MemoryScope, pause: Pause): Promise<void>;
	claim(scope: MemoryScope, threadId: string): Promise<void>;
}

/** 每个用户、助手和线程只保留一个等待位置。领取必须成功删除，不能忽略 ENOENT。 */
export class FileInteractionStore implements InteractionStore {
	private readonly root: string;
	constructor(root: string) { this.root = root; }

	private file(scope: MemoryScope, threadId: string) {
		assertId(threadId);
		return path.join(this.root, partition(scope.userId, scope.agent, threadId) + '.pending.json');
	}

	load(scope: MemoryScope, threadId: string, signal?: AbortSignal) {
		return readJson<Pause>(this.file(scope, threadId), constants.O_RDONLY | constants.O_NOFOLLOW, signal);
	}

	save(scope: MemoryScope, pause: Pause) {
		return replaceJson(this.file(scope, pause.threadId), pause);
	}

	claim(scope: MemoryScope, threadId: string) {
		return unlink(this.file(scope, threadId));
	}
}
