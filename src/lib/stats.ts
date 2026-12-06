import type { Set, TabStats } from './settings';

/** Sum of the counts of all enabled sets in one tab's stats. */
export function computeBadgeTotal(
	sets: Pick<Set, 'id' | 'enabled'>[],
	tabStats: Record<string, { count: number } | undefined> | null | undefined
): number {
	let total = 0;
	for (const set of sets) {
		if (set.enabled) total += tabStats?.[set.id]?.count ?? 0;
	}
	return total;
}

/** One tab's counts from its frames' counts: the counts added up, the values merged and sorted. */
export function mergeFrames(frames: Record<number, TabStats>): TabStats {
	const merged: TabStats = {};
	for (const stats of Object.values(frames)) {
		for (const [id, { count, list }] of Object.entries(stats)) {
			const into = (merged[id] ??= { count: 0, list: [] });
			into.count += count;
			into.list = [...new globalThis.Set([...into.list, ...list])].sort();
		}
	}
	return merged;
}
