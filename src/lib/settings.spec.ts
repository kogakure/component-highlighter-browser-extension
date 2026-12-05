import { describe, expect, it } from 'vitest';
import {
	isValidHex,
	makeSet,
	migrateLegacy,
	OLD_KEYS,
	parseImport,
	SET_DEFAULTS
} from './settings';

// Unwraps a parseImport result that the test expects to be non-null.
function parse(payload: unknown) {
	const result = parseImport(payload);
	if (!result) throw new Error('parseImport returned null');
	return { ...result, set: result.sets[0]! };
}

describe('makeSet', () => {
	it('fills defaults and always assigns a fresh id', () => {
		const set = makeSet({ name: 'A', id: 'fixed' });
		expect(set).toMatchObject({ ...SET_DEFAULTS, name: 'A' });
		expect(set.id).not.toBe('fixed');
	});
});

describe('parseImport', () => {
	describe('multi-set format (parsed.sets is an array)', () => {
		it('returns sets and customCSS for a valid payload', () => {
			const { sets, set, customCSS } = parse({
				sets: [{ id: 'abc', name: 'My Set', highlightColor: '#ff0000' }],
				customCSS: 'body {}'
			});
			expect(sets).toHaveLength(1);
			expect(set.id).toBe('abc');
			expect(set.name).toBe('My Set');
			expect(set.highlightColor).toBe('#ff0000');
			expect(customCSS).toBe('body {}');
		});

		it('fills missing set fields with SET_DEFAULTS', () => {
			const { set } = parse({ sets: [{ id: 'xyz' }], customCSS: '' });
			expect(set.dataAttribute).toBe(SET_DEFAULTS.dataAttribute);
			expect(set.outlineStyle).toBe(SET_DEFAULTS.outlineStyle);
		});

		it('filters entries without a string id', () => {
			const { sets, set } = parse({
				sets: [{ id: 'valid' }, { id: 123 }, { name: 'no id' }, null]
			});
			expect(sets).toHaveLength(1);
			expect(set.id).toBe('valid');
		});

		it('returns null when all sets are filtered out', () => {
			expect(parseImport({ sets: [{ id: 0 }, null] })).toBeNull();
		});

		it('defaults customCSS to empty string when absent', () => {
			expect(parse({ sets: [{ id: 'a' }] }).customCSS).toBe('');
		});

		it('defaults customCSS to empty string when non-string', () => {
			expect(parse({ sets: [{ id: 'a' }], customCSS: 42 }).customCSS).toBe('');
		});
	});

	describe('legacy flat format (no sets array)', () => {
		it('wraps flat keys into a single set', () => {
			const { sets, set } = parse({
				highlightColor: '#00ff00',
				outlineStyle: 'dashed',
				outlineWidth: 3,
				dataAttribute: 'data-widget'
			});
			expect(sets).toHaveLength(1);
			expect(set.highlightColor).toBe('#00ff00');
			expect(set.outlineStyle).toBe('dashed');
			expect(set.outlineWidth).toBe(3);
			expect(set.dataAttribute).toBe('data-widget');
		});

		it('ignores invalid outlineStyle values', () => {
			expect(parse({ outlineStyle: 'groove' }).set.outlineStyle).toBe(SET_DEFAULTS.outlineStyle);
		});

		it('ignores non-string highlightColor', () => {
			expect(parse({ highlightColor: 0xff0000 }).set.highlightColor).toBe(
				SET_DEFAULTS.highlightColor
			);
		});

		it('ignores non-number outlineWidth', () => {
			expect(parse({ outlineWidth: '3px' }).set.outlineWidth).toBe(SET_DEFAULTS.outlineWidth);
		});

		it('generates a new id for the wrapped set', () => {
			const { set } = parse({ highlightColor: '#aabbcc' });
			expect(typeof set.id).toBe('string');
			expect(set.id).toHaveLength(36); // UUID v4 length
		});
	});

	describe('invalid payloads', () => {
		it('returns null for null', () => expect(parseImport(null)).toBeNull());
		it('returns null for a primitive', () => expect(parseImport('string')).toBeNull());
		it('yields one default set for an empty object', () => {
			expect(parse({}).sets).toHaveLength(1);
		});
	});
});

describe('migrateLegacy', () => {
	it('wraps flat-key storage into a single set with correct defaults', () => {
		const result = migrateLegacy({});
		expect(result.sets).toHaveLength(1);
		const set = result.sets[0]!;
		expect(set.dataAttribute).toBe(SET_DEFAULTS.dataAttribute);
		expect(set.highlightColor).toBe(SET_DEFAULTS.highlightColor);
		expect(set.outlineStyle).toBe(SET_DEFAULTS.outlineStyle);
		expect(set.outlineWidth).toBe(SET_DEFAULTS.outlineWidth);
		expect(set.mode).toBe(SET_DEFAULTS.mode);
		expect(set.selectedComponent).toBe(SET_DEFAULTS.selectedComponent);
		expect(set.customComponentSearch).toBe(SET_DEFAULTS.customComponentSearch);
	});

	it('maps legacy flat fields into the set', () => {
		const set = migrateLegacy({
			dataAttribute: 'data-widget',
			highlightColor: '#ff0000',
			outlineStyle: 'dashed',
			outlineWidth: 3,
			mode: 'selected',
			selectedComponent: 'Sidebar',
			customComponentSearch: 'bar'
		}).sets[0]!;
		expect(set.dataAttribute).toBe('data-widget');
		expect(set.highlightColor).toBe('#ff0000');
		expect(set.outlineStyle).toBe('dashed');
		expect(set.outlineWidth).toBe(3);
		expect(set.mode).toBe('selected');
		expect(set.selectedComponent).toBe('Sidebar');
		expect(set.customComponentSearch).toBe('bar');
	});

	it('carries over global flags with defaults for missing keys', () => {
		const result = migrateLegacy({ activated: true, showInfo: true, customCSS: 'body{}' });
		expect(result.activated).toBe(true);
		expect(result.showInfo).toBe(true);
		expect(result.customCSS).toBe('body{}');
		expect(result.setStats).toEqual({});
	});

	it('defaults activated/showInfo/customCSS when absent', () => {
		const result = migrateLegacy({});
		expect(result.activated).toBe(false);
		expect(result.showInfo).toBe(false);
		expect(result.customCSS).toBe('');
	});

	it('returns keysToRemove matching OLD_KEYS', () => {
		expect(migrateLegacy({}).keysToRemove).toEqual(OLD_KEYS);
	});

	it('generates a unique id for the set', () => {
		const id1 = migrateLegacy({}).sets[0]!.id;
		const id2 = migrateLegacy({}).sets[0]!.id;
		expect(id1).toBeTruthy();
		expect(id1).not.toBe(id2);
	});
});

describe('isValidHex', () => {
	it('accepts 6-digit lowercase hex', () => expect(isValidHex('#aabbcc')).toBe(true));
	it('accepts 6-digit uppercase hex', () => expect(isValidHex('#AABBCC')).toBe(true));
	it('accepts mixed case', () => expect(isValidHex('#3b82f6')).toBe(true));
	it('rejects 3-digit shorthand', () => expect(isValidHex('#abc')).toBe(false));
	it('rejects named colours', () => expect(isValidHex('red')).toBe(false));
	it('rejects invalid characters', () => expect(isValidHex('#GGGGGG')).toBe(false));
	it('rejects empty string', () => expect(isValidHex('')).toBe(false));
	it('rejects missing hash', () => expect(isValidHex('aabbcc')).toBe(false));
	it('rejects 8-digit hex (rgba)', () => expect(isValidHex('#aabbccdd')).toBe(false));
});
