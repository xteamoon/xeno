interface Candidate { position: number; score: number }

// 最优在前。同分的记录按原文件顺序排列。
function order(a: Candidate, b: Candidate) {
	return b.score - a.score || a.position - b.position;
}

/** 每次查询一个选择器。堆顶是最差的入选项，比较通过后才改写这个位置。 */
export class TopK {
	private readonly heap: Candidate[] = [];
	private readonly limit: number;

	constructor(limit: number) {
		this.limit = limit;
	}

	offer(position: number, score: number) {
		const { heap, limit } = this;
		if (heap.length < limit) {
			heap.push({ position, score });
			if (heap.length === limit) {
				for (let i = Math.floor(limit / 2) - 1; i >= 0; i--) this.sink(i);
			}
			return;
		}
		const worst = heap[0];
		if (score < worst.score || (score === worst.score && position >= worst.position)) return;
		worst.position = position;
		worst.score = score;
		this.sink(0);
	}

	/** 已扫描完所有记录，只排序最终入选的位置。 */
	finish() {
		return this.heap.sort(order);
	}

	private sink(i: number) {
		const { heap } = this;
		const item = heap[i];
		while (2 * i + 1 < heap.length) {
			let child = 2 * i + 1;
			if (child + 1 < heap.length && order(heap[child + 1], heap[child]) > 0) child++;
			if (order(item, heap[child]) >= 0) break;
			heap[i] = heap[child];
			i = child;
		}
		heap[i] = item;
	}
}
