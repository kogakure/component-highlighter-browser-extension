import { beforeEach, describe, expect, it } from 'vitest';
import { makeSet, type Set } from './settings';
import { computeBadgeTotal, mergeFrames } from './stats';

describe('computeBadgeTotal', () => {
	let setA: Set, setB: Set, setC: Set;
	beforeEach(() => {
		setA = makeSet({ name: 'A' });
		setB = makeSet({ name: 'B' });
		setC = makeSet({ name: 'C', enabled: false });
	});

	it('sums counts for all enabled sets', () => {
		const stats = { [setA.id]: { count: 3 }, [setB.id]: { count: 5 } };
		expect(computeBadgeTotal([setA, setB], stats)).toBe(8);
	});

	it('skips disabled sets', () => {
		const stats = { [setA.id]: { count: 4 }, [setC.id]: { count: 10 } };
		expect(computeBadgeTotal([setA, setC], stats)).toBe(4);
	});

	it('returns 0 when stats slice is missing for a set', () => {
		expect(computeBadgeTotal([setA], {})).toBe(0);
	});

	it('returns 0 for empty sets array', () => {
		expect(computeBadgeTotal([], { anyId: { count: 99 } })).toBe(0);
	});

	it('handles null/undefined tabStats gracefully', () => {
		expect(computeBadgeTotal([setA], null)).toBe(0);
		expect(computeBadgeTotal([setA], undefined)).toBe(0);
	});
});

describe('mergeFrames', () => {
	it('adds up the counts and merges the values of every frame', () => {
		const frames = {
			0: { a: { count: 2, list: ['Card', 'Header'] } },
			7: { a: { count: 3, list: ['Button', 'Card'] }, b: { count: 1, list: ['X'] } }
		};
		expect(mergeFrames(frames)).toEqual({
			a: { count: 5, list: ['Button', 'Card', 'Header'] },
			b: { count: 1, list: ['X'] }
		});
	});
});
