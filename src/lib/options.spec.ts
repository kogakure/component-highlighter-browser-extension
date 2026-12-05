import { describe, expect, it } from 'vitest';
import { nextSet, normalizeSets } from './options.ts';
import { makeSet } from './settings.ts';

describe('nextSet', () => {
	it('names the set after its position and cycles through the 1.2.0 add colors', () => {
		const colors = [0, 1, 2, 3, 4, 5].map((n) => nextSet(n).highlightColor);
		expect(colors).toEqual(['#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#3b82f6', '#22c55e']);
		expect(nextSet(2).name).toBe('Set 3');
	});
});

describe('normalizeSets', () => {
	it('trims names and attributes and falls back to the defaults when empty', () => {
		const [a, b] = normalizeSets([
			makeSet({ name: ' Cards ', dataAttribute: ' data-ui ' }),
			makeSet({ name: '  ', dataAttribute: '' })
		]);
		expect([a?.name, a?.dataAttribute]).toEqual(['Cards', 'data-ui']);
		expect([b?.name, b?.dataAttribute]).toEqual(['Default', 'data-component']);
	});
});
