/** Pure helpers for the options page (SI-601). */
import { makeSet, SET_DEFAULTS, type Set } from './settings.ts';

export const PRESET_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#a855f7'];

/** The set "Add set" creates when there are `count` sets: name `Set n+1`, the next preset color. */
export function nextSet(count: number): Set {
	return makeSet({
		name: `Set ${count + 1}`,
		highlightColor: PRESET_COLORS[(count + 1) % PRESET_COLORS.length]!
	});
}

/** What gets stored: an empty name becomes "Default", an empty attribute `data-component`. */
export function normalizeSets(sets: Set[]): Set[] {
	return sets.map((s) => ({
		...s,
		name: s.name.trim() || SET_DEFAULTS.name,
		dataAttribute: s.dataAttribute.trim() || SET_DEFAULTS.dataAttribute
	}));
}
