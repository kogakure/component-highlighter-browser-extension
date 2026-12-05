import type { Set } from './settings';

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
